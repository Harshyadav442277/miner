const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** A calendar date the question asks about, as YYYY-MM-DD, or null for "now". */
export function requestedDate(text: string, now = new Date()): string | null {
  const s = String(text ?? "");
  const iso = s.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const pad = (n: number): string => String(n).padStart(2, "0");
  const named = s.match(/\b(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d{2})\b/i)
    ?? s.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(january|february|march|april|may|june|july|august|september|october|november|december),?\s+(20\d{2})\b/i);
  if (named) {
    const monthWord = /^\d/.test(named[1] ?? "") ? named[2] : named[1];
    const day = /^\d/.test(named[1] ?? "") ? named[1] : named[2];
    return `${named[3]}-${pad(MONTHS.indexOf(String(monthWord).toLowerCase()) + 1)}-${pad(Number(day))}`;
  }
  if (/\byesterday\b/i.test(s)) return new Date(now.getTime() - 86_400_000).toISOString().slice(0, 10);
  return null;
}
