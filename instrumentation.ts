/** Runs once per server process: checks the keys, then starts background work. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { env } = await import("@/lib/env");
  env(); // a missing or malformed key must stop the start, not surface at the first photo
  const { startAnalysisWorker } = await import("@/lib/ai/analysis-worker");
  const { drainDeletedFiles, loadItemPhoto, sweepOrphans } = await import("@/lib/media/store");
  startAnalysisWorker({ loadItemPhoto });
  const quietly = (work: () => Promise<unknown>) => () => void work().catch((e) => console.error("media cleanup failed", { name: (e as Error).name }));
  setInterval(quietly(drainDeletedFiles), 5_000).unref();
  setInterval(quietly(() => sweepOrphans()), 60 * 60 * 1000).unref();
}
