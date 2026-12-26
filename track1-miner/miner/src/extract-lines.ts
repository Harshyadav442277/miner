/**
 * Fields read by their own label in a receipt, an invoice or a message, before any guess by kind of value. The line breaks
 * used to be dropped first, so "Invoice No: HF-20931 / Date: 12 December 2026" gave the date as the invoice number and
 * "INVOICE Harbour" as the vendor (2026-12-26). Pure.
 */
const norm = (s: string): string[] => s.toLowerCase().replace(/[_#]/g, " ").replace(/\bnumber\b|\bnum\b|\bno\b\.?/g, "no").replace(/\bref(?:erence)?\b/g, "ref").split(/[^a-z0-9]+/).filter(Boolean);

/** Other words documents use for a field; the first list that holds the field's words applies. */
const SAME: Array<[RegExp, RegExp]> = [
  [/^(?:grand |invoice )?total(?: amount| due)?$|^(?:total )?amount(?: due)?$/, /^(?:grand )?total(?: (?:amount|due|paid|price))?$|^amount(?: due)?$|^balance due$/],
  [/^(?:merchant|vendor|seller|store|supplier|company)(?: name)?$/, /^(?:merchant|vendor|seller|store|supplier|sold by|company)(?: name)?$/],
  [/^sender(?: name)?$/, /^from$|^sender$/], [/^recipient$/, /^to$|^recipient$/], [/^customer(?: name)?$|^client$/, /^bill to$|^billed to$|^customer(?: name)?$|^client$/],
  [/^due date$|^payment due$|^deadline$/, /^due date$|^payment due$|^due(?: by)?$|^deadline$/],
  [/^(?:invoice |receipt |order )?date$/, /^(?:invoice |receipt |order |issue )?date$|^dated$|^issued$/],
  [/^(?:tax|vat)(?: amount)?$/, /^(?:sales )?(?:tax|vat|gst)$/],
];
const FIGURE = String.raw`(?:(?:[A-Z]{3}\s?|[$£€]\s?)?\d[\d,]*(?:\.\d+)?(?:\s?[A-Z]{3}\b)?)`;

/** Every "label: value" in the text: on its own line, after a bar, or inline before the next label. */
export function documentPairs(source: string): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (const line of source.split(/\r?\n|\s\|\s|\s{2,}/)) {
    const t = line.trim();
    const colon = /^([A-Za-z][A-Za-z #./_-]{0,30}?)\s*:\s*(\S.*)$/.exec(t);
    if (colon) {
      // "Receipt: BIHUN CAMPUR 43,181": the first word names the document, and the rest is its first line.
      out.push([colon[1]!, colon[2]!.replace(/[\s,;]+$/, "")]);
      if (/^(?:receipt|invoice|items?)$/i.test(colon[1]!)) { const f = new RegExp(`^(.+?)\\s+(${FIGURE})$`).exec(colon[2]!); if (f) out.push([f[1]!, f[2]!]); }
      continue;
    }
    // "TAX 7,618", "Total Due GBP 2,220.00"
    const figure = new RegExp(`^([A-Za-z][A-Za-z ]{1,30}?)\\s+(${FIGURE})[.]?$`).exec(t);
    if (figure) out.push([figure[1]!, figure[2]!]);
  }
  return out;
}

function matches(field: string, label: string): boolean {
  const f = norm(field).join(" "), l = norm(label).join(" ");
  if (!f || !l) return false;
  if (f === l) return true;
  const syn = SAME.find(([a]) => a.test(f))?.[1];
  if (syn) return syn.test(l);
  // Every word of the field in the label, and at most one word more: "invoice no" in "tax invoice no".
  const fw = f.split(" "), lw = l.split(" ");
  return fw.every((w) => lw.includes(w)) && lw.length <= fw.length + 1;
}

const DATE = /\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b|\b\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}\b|\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4}\b/i;

export function documentValue(name: string, source: string): string | null {
  const n = norm(name).join(" ");
  const hit = documentPairs(source).find(([l]) => matches(name, l))?.[1];
  if (hit) {
    // "Maria Santos <maria@…>": the sender is the name; the address is another field.
    if (/^sender(?: name)?$/.test(n)) return hit.replace(/\s*<[^>]*>.*$/, "").replace(/\.\s.*$/, "").trim();
    if (/\bdate\b|\bdeadline\b/.test(n)) return DATE.exec(hit)?.[0] ?? null;
    if (/\b(?:total|amount|subtotal|tax|vat|price|balance)\b/.test(n)) return new RegExp(FIGURE).exec(hit)?.[0]?.trim() ?? null;
    return hit.replace(/\.(?=\s[A-Z]).*$/, "").replace(/['"”’.,]+$/, "").trim() || null;
  }
  const flat = source.replace(/\s+/g, " ");
  // "Invoice #INV-8821", "Invoice 991 due …", "Receipt #8821", "SKU XK-441": the document's own word, then an identifier.
  const id = /^(.+?) (?:no|id|ref|code)$/.exec(n)?.[1] ?? (/^(?:sku|isbn|po|imei|vin)$/.test(n) ? n : null);
  if (id) {
    const m = new RegExp(String.raw`\b${id.replace(/ /g, "\\s+")}\b\s*(?:#|no\.?|number|id|ref\.?|reference|code)?\s*[:#]?\s*((?=[A-Z0-9/-]*\d)[A-Z0-9][A-Z0-9/-]*)(?![A-Za-z0-9/]|,\d)`, "i").exec(flat)?.[1];
    if (m && !DATE.test(m)) return m;
  }
  if (/^(?:total|total amount|amount|total due|amount due)$/.test(n)) {
    const m = new RegExp(String.raw`(?<![A-Za-z]|sub)\btotal(?:\s+(?:due|amount|paid))?\b\s*[:=]?\s*(${FIGURE})`, "i").exec(flat)?.[1];
    if (m) return m.trim();
  }
  if (/^(?:merchant|vendor|seller|store|supplier)(?: name)?$/.test(n)) {
    // "Invoice #INV-8821 from Acme Cloud Ltd dated …", "Receipt #8821 from Blue Bottle Coffee on …"
    const from = /\b(?:[Rr]eceipt|RECEIPT|[Ii]nvoice|INVOICE|[Bb]ill|[Oo]rder|[Pp]urchase)\b[^.:]{0,30}?\bfrom\s+((?:[A-Z][\w&'.-]*\s?){1,6}?)(?=\s+(?:on|dated|for|at|of)\b|[,:;]|\.\s|$)/.exec(flat)?.[1];
    if (from) return from.trim();
    // The first line of a document that is a company's name: "INVOICE / Harbour Freight Ltd / Invoice No: …".
    const lines = source.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    const named = lines.length > 2 ? lines.slice(0, 3).find((x) => !/:|\d/.test(x) && !/^(?:tax )?(?:invoice|receipt|bill|statement|order)$/i.test(x) && /^[A-Z]/.test(x) && x.split(/\s+/).length <= 6) : undefined;
    if (named) return named;
    // "BLUE BOTTLE COFFEE 12/03/2026 Latte 5.50": a receipt in one line opens with the shop.
    const caps = /^((?:[A-Z][A-Z&'.-]+\s+){1,5})(?=\d{1,4}[/-]\d{1,2}[/-]\d{1,4}\b)/.exec(flat)?.[1];
    if (caps) return caps.trim();
  }
  // A slashed date is copied as written: whether 12/03 is March or December is not the text's to say.
  if (/^(?:invoice |receipt |order |purchase )?date$/.test(n)) {
    const all = [...flat.matchAll(/(?<![\d/])\d{1,2}\/\d{1,2}\/\d{2,4}(?![\d/])/g)].map((m) => m[0]);
    if (all.length === 1 && !new RegExp(DATE.source.split("|").filter((_, i) => i !== 1).join("|"), "i").test(flat)) return all[0]!;
  }
  if (/\bdeadline\b/.test(n)) {
    const topic = n.replace(/\b(?:deadline|date|for|the)\b/g, " ").trim().split(/\s+/)[0] ?? "";
    const m = new RegExp(String.raw`${topic ? `\\b${topic.slice(0, 6)}\\w*\\b` : ""}[^.;,]{0,30}?\b(?:until|by|before)\s+(${DATE.source})`, "i").exec(flat)?.[1];
    if (m) return m;
  }
  return null;
}

export interface Request { names: string[]; source: string }

const LIST = String.raw`((?:[\w#-]+(?:\s+[\w#-]+){0,3})(?:\s*,\s*(?:and\s+)?[\w#-]+(?:\s+[\w#-]+){0,3})*(?:\s*,?\s+and\s+[\w#-]+(?:\s+[\w#-]+){0,3})?)`;
const split = (list: string): string[] => list.split(/\s*,\s*(?:and\s+)?|\s+and\s+/i).map((x) => x.replace(/^(?:the|its|a|an)\s+/i, "").replace(/_/g, " ").trim()).filter(Boolean).slice(0, 8);
/** Categories content.ts sweeps for itself: "the contact details", "dates and quantities". */
const CATEGORY = /\b(?:details|information|entities|quantities|dates|events|values|data|everything|facts|numbers|people|places|organi[sz]ations|text|content|points|contacts?)\b/i;

/**
 * An instruction that carries its own text: "Extract merchant, date and total from: Receipt …", "Receipt text: '…'. Extract the
 * merchant name, date and total amount.", or that whole sentence sent as both the content and the fields. Null when the
 * request names no specific field, or its text is elsewhere.
 */
export function embeddedRequest(text: string): Request | null {
  const t = text.trim();
  const lead = new RegExp(String.raw`^(?:please\s+)?extract\s+(?:the\s+)?${LIST}\s+from(?:\s+(?:this|the)(?:\s+\w+){1,3})?\s*:\s*(\S[\s\S]*)$`, "i").exec(t);
  if (lead && !CATEGORY.test(lead[1]!)) return { names: split(lead[1]!), source: unquote(lead[2]!) };
  const line = /^([\s\S]+?)[.\s]+Extract\s+(?:the\s+)?(?:amount|value|figure)\s+on\s+the\s+line\s+["“']([^"”']{1,40})["”']\.?$/i.exec(t);
  if (line) return { names: [line[2]!], source: unquote(line[1]!) };
  const tail = new RegExp(String.raw`^([\s\S]+?)(?<=[.!?'"”’\n])[.\s]*Extract\s+(?:the\s+)?${LIST}\s*\.?$`).exec(t);
  if (tail && !CATEGORY.test(tail[2]!)) {
    // "Content extraction on 2026-12-20: Receipt text: '…'": the date of the request is not the receipt's.
    const quoted = /['"“‘]([\s\S]+)['"”’]\s*$/.exec(tail[1]!.trim());
    return { names: split(tail[2]!), source: quoted ? quoted[1]!.trim() : tail[1]!.trim() };
  }
  return null;
}
const unquote = (s: string): string => s.trim().replace(/^(["'“‘])([\s\S]*)["'”’]\.?$/, "$2").trim();
