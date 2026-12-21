/** The stored spelling of a link to a shop page, or null when it is none. Only https, so it is safe to show as a link. */
export function shopUrl(text: string): string | null {
  const typed = text.trim();
  if (!typed || typed.length > 2000) return null;
  const url = URL.parse(/^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`);
  if (!url) return null;
  if (url.protocol === "http:") url.protocol = "https:";
  if (url.protocol !== "https:" || url.port || url.username || url.password || !url.hostname.includes(".")) return null;
  url.hash = "";
  return url.href.length > 2000 ? null : url.href;
}

const TRACKING = /^(utm_.*|gclid|gbraid|wbraid|fbclid|msclkid|affiliate.*|awc|srsltid|_ga|_gl)$/i;
/** For comparing links: without the parts that only say where a visitor came from. */
export function pageKey(link: string): { host: string; page: string } {
  const url = new URL(link);
  const host = url.hostname.replace(/^www\./, "");
  const query = [...url.searchParams].filter(([name]) => !TRACKING.test(name)).map(([name, value]) => `${name}=${value}`).sort().join("&");
  return { host, page: `${host}${url.pathname.replace(/\/+$/, "")}${query && `?${query}`}` };
}
/** The same page without telling the shop where the link was found. */
export function withoutTracking(link: string): string {
  const url = new URL(link);
  for (const name of [...url.searchParams.keys()]) if (TRACKING.test(name)) url.searchParams.delete(name);
  return url.href;
}
