const PARTS = /^v?(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z.-]+)?$/;

/** "v1.2.3" as "1.2.3". Null for everything that is no version, and for builds that were never released. */
export function readVersion(text: unknown): string | null {
  const version = typeof text === "string" && text.length <= 40 && PARTS.test(text) ? text.replace(/^v/, "") : null;
  return version?.startsWith("0.0.0") ? null : version;
}

/** `latest` is a stable version. A pre-release comes before the stable version with the same number. */
export function isNewer(latest: string, installed: string): boolean {
  const [a, b] = [latest, installed].map((version) => PARTS.exec(version)!);
  for (const i of [1, 2, 3]) if (a[i] !== b[i]) return Number(a[i]) > Number(b[i]);
  return !a[4] && !!b[4];
}
