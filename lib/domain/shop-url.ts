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
