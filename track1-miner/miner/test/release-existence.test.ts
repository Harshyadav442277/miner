import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePackages, securityReview } from "../src/securityreview";

/** OSV lists nothing; the registry answers `registry` for any release. */
async function withRegistry<T>(registry: number | "down", run: (asked: string[]) => Promise<T>): Promise<T> {
  const real = globalThis.fetch;
  const asked: string[] = [];
  globalThis.fetch = (async (u: string | URL | Request) => {
    const url = String(u);
    if (url.includes("api.osv.dev")) return new Response(JSON.stringify({ results: [{}] }), { status: 200 });
    asked.push(url);
    if (registry === "down") throw new Error("down");
    return new Response("{}", { status: registry });
  }) as typeof fetch;
  try { return await run(asked); } finally { globalThis.fetch = real; }
}

test("a release the registry does not have is never called Secure", async () => {
  // Production, 2026-12-07: "Secure: OSV.dev lists no known vulnerability for zzq-no-such-pkg-81723@1.0.0."
  await withRegistry(404, async () => {
    const r = await securityReview("", "zzq-no-such-pkg-81723@1.0.0");
    assert.equal(r.verdict, "insufficient_input");
    assert.equal(r.error, "package_not_found");
    assert.equal(r.confidence, 0);
    assert.doesNotMatch(r.reason, /\bSecure\b/);
    assert.match(r.reason, /zzq-no-such-pkg-81723@1\.0\.0/);
  });
});

test("a release the registry has, with nothing in OSV, is Secure", async () => {
  await withRegistry(200, async (asked) => {
    const r = await securityReview("", "lodash@4.17.21");
    assert.equal(r.verdict, "Secure");
    assert.equal(r.confidence, 0.9);
    assert.deepEqual(asked, ["https://registry.npmjs.org/lodash/4.17.21"]);
  });
});

test("a partial npm version is looked up by package name, and a package that exists does not confirm it", async () => {
  await withRegistry(200, async (asked) => {
    const r = await securityReview("", "lodash@4.17");
    assert.deepEqual(asked, ["https://registry.npmjs.org/lodash/latest"]);
    assert.equal(r.confidence, 0.6);
    assert.match(r.reason, /not confirmed/);
  });
});

test("a version read from the registry is not looked up a second time", async () => {
  const real = globalThis.fetch;
  const asked: string[] = [];
  globalThis.fetch = (async (u: string | URL | Request) => {
    const url = String(u);
    if (url.includes("api.osv.dev")) return new Response(JSON.stringify({ results: [{}] }), { status: 200 });
    asked.push(url);
    return new Response(JSON.stringify({ version: "4.17.21" }), { status: 200 });
  }) as typeof fetch;
  try {
    const r = await securityReview("Is the npm package lodash secure?");
    assert.equal(r.confidence, 0.9);
    assert.deepEqual(asked, ["https://registry.npmjs.org/lodash/latest"]);
  } finally { globalThis.fetch = real; }
});

test("when the registry does not answer, the verdict says the release was not confirmed", async () => {
  await withRegistry("down", async () => {
    const r = await securityReview("", "requests==2.32.3");
    assert.equal(r.verdict, "Secure");
    assert.equal(r.confidence, 0.6);
    assert.match(r.reason, /not confirmed/);
  });
});

test("an ecosystem whose registry is not read says so", async () => {
  await withRegistry(200, async (asked) => {
    const r = await securityReview("", "org.apache.commons:commons-text:1.10.0");
    assert.equal(r.verdict, "Secure");
    assert.equal(r.confidence, 0.7);
    assert.match(r.reason, /not confirmed/);
    assert.deepEqual(asked, []);
  });
});

test("a version written after 'npm package <name>' is the version checked", () => {
  // Production, 2026-12-07: "Is the npm package lodash 4.17.15 secure?" ignored the version and read the latest.
  for (const q of ["Is the npm package lodash 4.17.15 secure?", "Check the npm package lodash version 4.17.15."]) {
    assert.deepEqual(parsePackages(q), [{ ecosystem: "npm", name: "lodash", version: "4.17.15" }], q);
  }
  assert.deepEqual(parsePackages("Is the PyPI package requests 2.19.0 safe?"), [{ ecosystem: "PyPI", name: "requests", version: "2.19.0" }]);
});
