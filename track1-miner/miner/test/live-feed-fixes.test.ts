import { test } from "node:test";
import assert from "node:assert/strict";
import { applyClaim, claimedTransfer } from "../src/txclaim";
import { kindsSentence, type WeatherKinds } from "../src/weather-kinds";
import { unsupportedMetric } from "../src/onchain-metric";
import { lookalikeMarkers } from "../src/urlscan";
import { geocode, resetGeocodeCache } from "../src/weather-upstream";

const tx = (contract_called: boolean) => ({
  hash: "0x" + "1".repeat(64), chain: "ethereum", verdict: "confirmed" as const, confidence: 1, reason: "Confirmed.",
  transaction: { value: "0", symbol: "ETH", from: "0x" + "a".repeat(40), to: "0x" + "b".repeat(40), block_number: 1, token_transfers: 0, token_transfer_details: null, contract_called },
}) as never;

test("coin a contract may have passed on is not denied from the transaction's own value", () => {
  const claim = claimedTransfer("Did the sender receive 231.24 ETH in this transaction?")!;
  const hidden = applyClaim(tx(true), claim);
  assert.equal(hidden.claim_holds, null);
  assert.match(hidden.reason, /^Not established/);
  assert.equal(applyClaim(tx(false), claim).claim_holds, false);
});

test("a storm question gets a verdict on thunder and wind", () => {
  const calm: WeatherKinds = { rain_mm: 2, snow_mm: 0, sleet_mm: 0, thunder: false, fog: false, max_wind_kmh: 20, clear_share: null };
  const said = kindsSentence("Is there storm risk at Kotka over the next 48 hours?", "Kotka", "48 hours", "rain", 2, calm);
  assert.match(said!, /^No: neither thunderstorms nor strong wind/);
});

test("a holder count is not answered with a balance", () => {
  assert.ok(unsupportedMetric("How many addresses hold the token 0xabc?", "", "native_balance"));
  assert.equal(unsupportedMetric("How much ETH does 0xabc hold?", "", "native_balance"), null);
});

test("a domain written before the @ is named as not the site", () => {
  assert.match(lookalikeMarkers(new URL("https://www.tesco.com@httpbun.com/get")).join(" "), /opens httpbun\.com/);
  assert.equal(lookalikeMarkers(new URL("https://user@example.org/")).some((m) => m.includes("user name")), false);
});

test("a city named with its country is the city, not the region around it", async () => {
  const hits = [
    { addresstype: "state", display_name: "Valparaiso Region, Chile", lat: "-32.6", lon: "-70.85" },
    { addresstype: "city", display_name: "Valparaíso, Provincia de Valparaíso, Valparaiso Region, Chile", lat: "-33.04", lon: "-71.62" },
  ];
  const fake = (async () => new Response(JSON.stringify(hits), { status: 200 })) as typeof fetch;
  resetGeocodeCache();
  assert.equal((await geocode("Valparaiso, Chile", 3000, fake))!.latitude, -33.04);
  resetGeocodeCache();
  assert.equal((await geocode("Valparaiso Region, Chile", 3000, fake))!.latitude, -32.6);
});
