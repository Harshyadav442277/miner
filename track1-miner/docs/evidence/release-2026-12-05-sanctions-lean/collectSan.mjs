// node collectSan.mjs <out.json> : ask production /sanctions-screen a varied set of names, keep the served body
import { writeFileSync } from "node:fs";
const names = [
  "Garantex Europe OU", "Lazarus Group", "Viktor Bout", "Kraken (Payward, Inc.)", "Coinbase Global, Inc.", "Uniswap Labs / Hayden Adams",
  "Tornado Cash", "Sberbank", "Rosneft", "Wagner Group", "Hamas", "Hezbollah", "Islamic Revolutionary Guard Corps", "Bank Melli Iran",
  "Nicolas Maduro Moros", "Kim Jong Un", "Vladimir Putin", "Mohammad Javad Zarif", "Evgeny Prigozhin", "Oleg Deripaska",
  "Microsoft Corporation", "Apple Inc.", "John Smith", "Maria Garcia", "Wei Zhang", "Ahmed Mohamed", "Viet Tien Garment", "Lazarus Group Logistics",
  "Binance Holdings Ltd", "Huione Group", "Cryptex", "Sinbad.io", "Blender.io", "Aeroflot", "Gazprom Neft", "Banco Nacional de Cuba",
  "Acme Widgets LLC", "Pacific Rim Trading Co", "Hassan Nasrallah", "Abu Bakr al-Baghdadi", "Joaquin Guzman Loera", "Pablo Escobar",
  "Taylor Swift", "Elon Musk", "Alexander Mikhailovich Ionov", "Zeus Logistics", "Tehran Petrochemical Co", "Nordic Seafood AB", "Mira Patel", "Grupo Aval",
];
const wallets = [
  "0x098B716B8Aaf21512996dC57EB0615e2383E2f96", "0x7FF9cFad3877F21d41Da833E2F775dB0569eE3D9", "0x1c9e4b7a2d5f8036be1a4c7d0f3b6e9a2c5d8f01",
  "0x8f1c4e7a0d3b6952cf8e1b4a7d0c3f6b9e2a5d34", "3Lpoy53K625zVeE47ZasiG5jGkAxJ27kh1", "4WvSzMHA4xNGjKyho4hY9xzutmapd779ip8TVDzqmtZq",
  "TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE", "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq",
];
const out = [];
const get = async (qs) => {
  try {
    const r = await fetch(`https://miner-wine.vercel.app/sanctions-screen?${qs}`, { signal: AbortSignal.timeout(30_000) });
    return { status: r.status, body: await r.json() };
  } catch (e) { return { status: 0, body: { error: String(e) } }; }
};
for (const n of names) out.push({ q: n, ...(await get(`name=${encodeURIComponent(n)}`)) });
for (const w of wallets) out.push({ q: w, ...(await get(`wallet=${encodeURIComponent(w)}`)) });
writeFileSync(process.argv[2], JSON.stringify(out));
console.log("rows", out.length, "ok", out.filter((o) => o.status === 200 && o.body.answer).length, "matched", out.filter((o) => o.body.matched === true).length);
