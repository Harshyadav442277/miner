import { test } from "node:test";
import assert from "node:assert/strict";
import { namedFieldValues } from "../src/content";
import { documentValue, embeddedRequest } from "../src/extract-lines";
import { fitPairs } from "../src/intent-fields";

const brief = (names: string[], text: string): string => fitPairs(namedFieldValues(names, text).flatMap((v, i): Array<[string, string]> => (v ? [[names[i]!, v]] : [])));

// Requests routed to CONTENT_EXTRACTION, 19-26 December 2026. The invoice's number was given as its date.
test("a field is read beside the label the document prints", () => {
  const invoice = "INVOICE\nHarbour Freight Ltd\nInvoice No: HF-20931\nDate: 12 December 2026\nBill to: Kestrel Foods Ltd\nSubtotal GBP 1,850.00\nVAT GBP 370.00\nTotal Due GBP 2,220.00\nDue date: 11 January 2027";
  assert.deepEqual(namedFieldValues(["invoice number", "vendor", "total", "due date", "subtotal", "VAT", "date", "customer"], invoice),
    ["HF-20931", "Harbour Freight Ltd", "GBP 2,220.00", "11 January 2027", "GBP 1,850.00", "GBP 370.00", "12 December 2026", "Kestrel Foods Ltd"]);
  assert.equal(brief(["invoice number", "vendor", "total", "due date"], invoice), "no:HF-20931;vendor:Harbour Freight Ltd;total:GBP 2,220.00;due:11 January 2027");
  assert.equal(brief(["booking reference", "hotel", "total", "cancellation deadline"], "Booking ref HT-5521. Harbour View Hotel, 2 nights from 4 January 2027, total EUR 248.00, free cancellation until 1 January 2027."),
    "ref:HT-5521;hotel:Harbour View Hotel;total:EUR 248.00;deadline:1 January 2027");
  assert.match(brief(["sender", "meeting date", "location", "phone"], "From: Maria Santos <maria.santos@example.org>\nSubject: Workshop\n\nHello all, the planning workshop is on 19 January 2027 at 14:00 in Accra. Please call me on +233 24 555 0183 if you cannot attend."),
    /sender:Maria Santos;date:.*2027;location:Accra;phone:\+233 24 555 0183/);
  assert.equal(documentValue("total", "Subtotal 12.00\nTip 2.00"), null, "a subtotal is not the total");
  assert.equal(documentValue("invoice number", "Invoice from Acme, 12 December 2026"), null);
});

test("an instruction that carries its own text gives the fields and the text apart", () => {
  const read = (t: string): string | null => { const r = embeddedRequest(t); return r && brief(r.names, r.source); };
  assert.equal(read("Extract merchant, date and total from: Receipt #8821 from Blue Bottle Coffee on 2026-11-04: Total $14.75 USD."), "merchant: Blue Bottle Coffee; date: 2026-11-04; total: $14.75 USD");
  assert.equal(read("Extract invoice_number, vendor, date and total from: Invoice #INV-8821 from Acme Cloud Ltd dated 2026-11-30 for Total Due: $14,250.00."), "invoice number:INV-8821;vendor:Acme Cloud Ltd;date:2026-11-30;total:$14,250.00");
  assert.equal(read("Receipt text: 'BLUE BOTTLE COFFEE 12/03/2026 Latte 5.50 Croissant 4.25 Tax 0.85 Total 10.60'. Extract the merchant name, date and total amount."), "merchant name: BLUE BOTTLE COFFEE; date: 12/03/2026; total amount: 10.60");
  assert.equal(read("Content extraction on 2026-12-20: Listing text: 'SKU XK-441, warehouse Leeds, quantity 37 units, price USD 19.99.' Extract SKU, quantity and price."), "SKU: XK-441; quantity: 37 units; price: USD 19.99");
  assert.equal(read("Content extraction on 2026-12-20: Email text: 'From: Priya Shah. Subject: Invoice 991 due 2027-01-15 for EUR 2,400.' Extract sender, invoice number and amount."), "sender: Priya Shah; invoice number: 991; amount: EUR 2,400");
  assert.equal(read("Content extraction on 2026-12-20: Receipt text: 'MERCHANT: Blue Bottle Coffee  DATE: 2026-12-18  TOTAL: GBP 14.50'. Extract merchant, date and total."), "merchant: Blue Bottle Coffee; date: 2026-12-18; total: GBP 14.50");
  assert.equal(read('Receipt: BIHUN CAMPUR 43,181 | SUBTOTAL 76,181 | TAX 7,618 | TOTAL 83,799. Extract the amount on the line "TAX".'), "TAX: 7,618");
  assert.equal(embeddedRequest("Extract the contact details from: Reach us at support@example.com"), null, "a category is swept as before");
  assert.equal(embeddedRequest("The dentist will extract the tooth and clean the gap."), null);
  assert.equal(embeddedRequest("Booking ref HT-5521. Harbour View Hotel."), null);
});
