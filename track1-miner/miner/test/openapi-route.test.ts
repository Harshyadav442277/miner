import { test } from "node:test";
import assert from "node:assert/strict";
import { OPENAPI } from "../src/openapi-spec";

test("the served OpenAPI description covers the registered endpoints and the current intent count", () => {
  const spec = OPENAPI as { openapi: string; info: { description: string }; paths: Record<string, unknown> };
  assert.equal(spec.openapi, "3.1.0");
  for (const p of ["/sanctions-screen", "/company-registry", "/chat", "/web-search", "/fact-check", "/ssl-check", "/cross-chain", "/hashprice", "/swap-route", "/vuln-triage", "/email-security"]) assert.ok(spec.paths[p], p);
  assert.match(spec.info.description, /48 intents/);
});
