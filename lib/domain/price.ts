/** "12,50", "12.50", "1.299" or "1,299.00" in cents. The last sign with one or two digits behind it is the decimal one. */
export function parsePrice(text: string): number {
  const [, whole, cents = ""] = /^(.*?)(?:[.,](\d{1,2}))?$/.exec(text.trim())!;
  return Math.round(Number(`${whole.replace(/[.,\s’'](?=\d{3})/g, "")}.${cents || 0}`) * 100);
}
