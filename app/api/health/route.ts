import { appPool, authPool } from "@/lib/db/pools";
import { EXPECTED_SCHEMA_VERSION } from "@/lib/db/schema-version";
import { mediaRootIsWritable } from "@/lib/media/store";

export const dynamic = "force-dynamic";

/** Says only ok or not ok. The reason goes to the log of the container. */
export async function GET() {
  const failed: string[] = [];
  const check = async (name: string, probe: () => Promise<boolean>) => {
    if (!(await probe().catch(() => false))) failed.push(name);
  };
  await Promise.all([
    check("schema", async () => (await appPool().query("SELECT 1 FROM app.schema_migrations WHERE version = $1", [EXPECTED_SCHEMA_VERSION])).rowCount === 1),
    check("auth database", async () => (await authPool().query("SELECT 1 FROM auth.setup_state")).rowCount === 1),
    check("media directory", mediaRootIsWritable),
  ]);
  if (failed.length > 0) console.error("health check failed:", failed.join(", "));
  return Response.json({ ok: failed.length === 0 }, { status: failed.length ? 503 : 200, headers: { "Cache-Control": "no-store" } });
}
