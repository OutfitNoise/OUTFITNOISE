import "server-only";
import { setTimeout as sleep } from "node:timers/promises";
import { and, eq, sql } from "drizzle-orm";
import { readAiSettings } from "@/lib/ai/credentials";
import { AiError, type AiErrorCode, type AnalysisErrorCode } from "@/lib/ai/errors";
import { mergeAnalysis } from "@/lib/ai/merge-analysis";
import type { ItemAnalysis } from "@/lib/ai/schemas";
import { analyzeItemPhoto } from "@/lib/ai/tasks";
import { appPool } from "@/lib/db/pools";
import { analysisJobs, items } from "@/lib/db/schema";
import { runAsUser, type Tx } from "@/lib/db/user-transaction";

const CONCURRENCY = 2;
/** Provider calls per job, whatever happens in between. */
const MAX_ATTEMPTS = 2;
/** Well above the 45 s a model gets, so a lease only expires when its process is gone. */
const LEASE_SECONDS = 120;
const RETRY_SECONDS = 20;
/**
 * The SQL function hands an expired job out again so that it can be closed. The bound is far above MAX_ATTEMPTS,
 * otherwise a crash during that closing step would strand the job; runOneJob never calls a provider beyond it.
 */
const HANDOUT_LIMIT = 1_000;
const IDLE_MS = { min: 500, max: 4_000, afterError: 15_000 };
const WORTH_RETRYING: ReadonlySet<AiErrorCode> = new Set(["timeout", "rate_limited", "unreachable", "provider_error"]);

export type EnqueueResult = "queued" | "already_active" | "not_configured" | "not_found";

/** Safe to repeat: the partial unique index allows one active job per item. */
export async function enqueueAnalysis(tx: Tx, userId: string, itemId: string): Promise<EnqueueResult> {
  const settings = await readAiSettings(tx, userId);
  if (!settings?.visionModel) return "not_configured";
  const item = await lockItem(tx, userId, itemId);
  if (!item) return "not_found";
  const created = await tx
    .insert(analysisJobs)
    .values({ userId, itemId, itemVersion: item.version })
    .onConflictDoNothing()
    .returning({ id: analysisJobs.id });
  if (!created.length) return "already_active";
  await setItem(tx, userId, itemId, { analysisStatus: "queued", analysisError: null });
  return "queued";
}

export type WorkerOptions = {
  /** Reads the stored photo under the owner's rights; null when there is none. */
  loadItemPhoto: (userId: string, itemId: string) => Promise<Buffer | null>;
  analyze?: (userId: string, photo: Buffer) => Promise<ItemAnalysis>;
};

type Job = { id: string; userId: string; itemId: string; attempts: number };

async function claimJob(): Promise<Job | null> {
  const { rows } = await appPool().query<{ job_id: string; owner_id: string; item_id: string; attempts: number }>(
    "SELECT job_id, owner_id, item_id, attempts FROM app.claim_analysis_job($1, $2)",
    [LEASE_SECONDS, HANDOUT_LIMIT],
  );
  const row = rows[0];
  return row ? { id: row.job_id, userId: row.owner_id, itemId: row.item_id, attempts: row.attempts } : null;
}

/** Processes at most one job and returns whether there was one. */
export async function runOneJob({ loadItemPhoto, analyze = analyzeItemPhoto }: WorkerOptions): Promise<boolean> {
  const job = await claimJob();
  if (!job) return false;
  if (job.attempts > MAX_ATTEMPTS) {
    await fail(job, "interrupted");
    return true;
  }
  if (!(await finish(job, {}, { analysisStatus: "running" }))) return true;
  let analysis: ItemAnalysis;
  try {
    const photo = await loadItemPhoto(job.userId, job.itemId);
    if (!photo) {
      await fail(job, "photo_missing");
      return true;
    }
    analysis = await analyze(job.userId, photo);
  } catch (error) {
    if (!(error instanceof AiError)) {
      console.error("analysis failed unexpectedly", { name: (error as Error).name });
      await fail(job, "interrupted");
    } else if (WORTH_RETRYING.has(error.code) && job.attempts < MAX_ATTEMPTS) {
      // A short lease doubles as the waiting time before the second attempt.
      const leaseUntil = sql`now() + make_interval(secs => ${RETRY_SECONDS})`;
      await finish(job, { leaseUntil }, { analysisStatus: "queued" });
    } else {
      await fail(job, error.code);
    }
    return true;
  }
  // The answer is paid for, so a short database hiccup must not throw it away.
  await withRetry(() => saveAnalysis(job, analysis));
  return true;
}

const saveAnalysis = (job: Job, analysis: ItemAnalysis) =>
  finish(job, { status: "done", leaseUntil: null }, (item) => ({
    ...mergeAnalysis(item, analysis),
    analysisStatus: "done",
    analysisError: null,
    version: item.version + 1,
  }));

const fail = (job: Job, analysisError: AnalysisErrorCode) =>
  finish(job, { status: "failed", leaseUntil: null }, { analysisStatus: "failed", analysisError });

type Item = typeof items.$inferSelect;
type ItemChange = Partial<typeof items.$inferInsert>;

/**
 * Writes job and item together, but only while this worker still holds the job. A deleted item or a lease that moved
 * on turns the late result into nothing. The item is locked first, in the same order as a cascading delete.
 */
async function finish(
  job: Job,
  jobChange: Record<string, unknown>,
  itemChange: ItemChange | ((item: Item) => ItemChange),
): Promise<boolean> {
  return runAsUser(job.userId, async (tx) => {
    const item = await lockItem(tx, job.userId, job.itemId);
    if (!item) return false;
    const held = and(
      eq(analysisJobs.id, job.id),
      eq(analysisJobs.status, "running"),
      eq(analysisJobs.attempts, job.attempts),
    );
    const own = await tx.update(analysisJobs).set({ status: "running", ...jobChange }).where(held).returning({ id: analysisJobs.id });
    if (!own.length) return false;
    await setItem(tx, job.userId, job.itemId, typeof itemChange === "function" ? itemChange(item) : itemChange);
    return true;
  });
}

async function lockItem(tx: Tx, userId: string, itemId: string): Promise<Item | undefined> {
  const [item] = await tx.select().from(items).where(and(eq(items.userId, userId), eq(items.id, itemId))).for("update");
  return item;
}

const setItem = (tx: Tx, userId: string, itemId: string, change: ItemChange) =>
  tx.update(items).set({ ...change, updatedAt: new Date() }).where(and(eq(items.userId, userId), eq(items.id, itemId)));

async function withRetry(work: () => Promise<unknown>): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      await work();
      return;
    } catch (error) {
      if (attempt === 3) throw error;
      await sleep(attempt * 500);
    }
  }
}

async function loop(options: WorkerOptions, signal: AbortSignal): Promise<void> {
  let idle = IDLE_MS.min;
  while (!signal.aborted) {
    try {
      if (await runOneJob(options)) {
        idle = IDLE_MS.min;
        continue;
      }
      idle = Math.min(idle * 2, IDLE_MS.max);
    } catch (error) {
      // The job keeps its lease and comes back on its own.
      console.error("analysis worker error", { code: (error as { code?: string }).code ?? (error as Error).name });
      idle = IDLE_MS.afterError;
    }
    await sleep(idle, undefined, { signal, ref: false }).catch(() => {});
  }
}

// Survives hot reloads in development, like the connection pools.
const store = globalThis as unknown as { garderobeAnalysisWorker?: AbortController };

/** Starts the loops once per process. The returned function stops them after their current job. */
export function startAnalysisWorker(options: WorkerOptions): () => void {
  if (!store.garderobeAnalysisWorker) {
    const controller = (store.garderobeAnalysisWorker = new AbortController());
    for (let i = 0; i < CONCURRENCY; i++) void loop(options, controller.signal);
  }
  return () => {
    store.garderobeAnalysisWorker?.abort();
    store.garderobeAnalysisWorker = undefined;
  };
}
