/**
 * The value written beside a field's own words: "net goods weight 720 kg", "free cancellation until 1 January 2027".
 * Taking the text's first quantity gave the carrier's chargeable weight as the net goods weight (live, 2026-12-26).
 */
const MONTH = "(?:January|February|March|April|May|June|July|August|September|October|November|December)";
const DATE = String.raw`(?:\d{1,2}\s+${MONTH}(?:\s+\d{4})?|${MONTH}\s+\d{1,2}(?:,?\s+\d{4})?|\d{4}-\d{2}-\d{2})`;
const AMOUNT = String.raw`(?:(?:USD|EUR|GBP|INR|JPY|CHF)\s?|[$£€]\s?)\d[\d,]*(?:\.\d+)?`;
const QUANTITY = String.raw`\d[\d,]*(?:\.\d+)?\s?(?:kg|g|tonnes?|lbs?|km|cm|mm|m|litres?|liters?|units?|boxes|pallets?|nights?|days?|hours?|minutes?|GB|TB|MB|%)(?![A-Za-z])`;
const VALUE = new RegExp(`${DATE}|${AMOUNT}|${QUANTITY}`, "i");

/** Words that say what kind of value is wanted and are rarely written beside it. */
const KIND = /^(?:date|deadline|time|value|amount|number|the|of|in|a|an)$/;

export function clauseValue(field: string, source: string): string | null {
  const words = field.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w && !KIND.test(w));
  if (!words.length) return null;
  // A comma or full stop inside a figure ("1,200", "2.5") does not end its clause.
  for (const clause of source.split(/;|[.,](?!\d)|\n/)) {
    const low = clause.toLowerCase();
    let end = 0;
    const all = words.every((w) => {
      const at = low.search(new RegExp(String.raw`\b${w}\b`));
      if (at >= 0) end = Math.max(end, at + w.length);
      return at >= 0;
    });
    const value = all ? clause.slice(end).match(VALUE)?.[0] : undefined;
    if (value) return value.trim();
  }
  return null;
}

/** "hotel" in "Harbour View Hotel": the capitalised name that ends with the field's own word. */
export function namedByKind(field: string, source: string): string | null {
  if (!/^(?:hotel|airport|bank|university|hospital|school|museum|station|restaurant|cafe)$/i.test(field)) return null;
  const word = field.charAt(0).toUpperCase() + field.slice(1).toLowerCase();
  return source.match(new RegExp(String.raw`\b(?:[A-Z][\w'&-]*\s+){1,4}${word}\b`))?.[0] ?? null;
}
