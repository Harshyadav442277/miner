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
    const r = await securityReview("", "npm zzq-no-such-pkg-81723@1.0.0");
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

/** The registries hold `have` ("npm name 1.2.3"); OSV lists `vulns` for the ecosystem named there and records what it was asked. */
async function registries<T>(have: string[], run: (osv: unknown[]) => Promise<T>, down: string[] = []): Promise<T> {
  const real = globalThis.fetch;
  const osv: unknown[] = [];
  globalThis.fetch = (async (u: string | URL | Request, init?: RequestInit) => {
    const url = String(u);
    if (url.includes("api.osv.dev")) {
      const queries = (JSON.parse(String(init!.body)) as { queries: Array<{ package: { name: string; ecosystem: string }; version: string }> }).queries;
      osv.push(...queries.map((q) => `${q.package.ecosystem} ${q.package.name} ${q.version}`));
      return Response.json({ results: queries.map(() => ({})) });
    }
    const npm = /registry\.npmjs\.org\/([^/]+)\/(.+)$/.exec(url), pypi = /pypi\.org\/pypi\/([^/]+)\/([^/]+)\/json$/.exec(url);
    if (!npm && !pypi) throw new Error(`unexpected read ${url}`);
    if (down.includes(npm ? "npm" : "PyPI")) throw new Error("down");
    return new Response("{}", { status: have.includes(npm ? `npm ${npm[1]} ${npm[2]}` : `PyPI ${pypi![1]} ${pypi![2]}`) ? 200 : 404 });
  }) as typeof fetch;
  try { return await run(osv); } finally { globalThis.fetch = real; }
}

test("a package named without its ecosystem is looked for on npm and PyPI before anything is said of it", async () => {
  await registries(["PyPI pyonly 3.1.0", "npm jsonly 2.0.1", "npm twin 1.0.0", "PyPI twin 1.0.0"], async (osv) => {
    const py = await securityReview("", "pyonly@3.1.0");
    assert.deepEqual([py.verdict, osv.splice(0)], ["Secure", ["PyPI pyonly 3.1.0"]]);
    assert.match(py.reason, /No ecosystem was named: pyonly@3\.1\.0 is a PyPI release/);
    assert.deepEqual([(await securityReview("", "Is jsonly@2.0.1 safe?")).verdict, osv.splice(0)], ["Secure", ["npm jsonly 2.0.1"]]);
    const twin = await securityReview("", "twin@1.0.0");
    assert.deepEqual(osv.splice(0), ["npm twin 1.0.0"]);
    assert.match(twin.summary!, /exists on both npm and PyPI; the npm package was checked/);
    const none = await securityReview("", "neither@9.9.9");
    assert.deepEqual([none.verdict, none.error, osv.splice(0)], ["insufficient_input", "ecosystem_needed", []]);
    assert.match(none.reason, /^Neither npm nor PyPI has neither@9\.9\.9.*Say which ecosystem/);
    const some = await securityReview("", "jsonly@2.0.1, neither@9.9.9");
    assert.match(some.reason, /OSV\.dev lists no known vulnerability for jsonly@2\.0\.1\..*Neither npm nor PyPI has neither@9\.9\.9/);
    // A stated ecosystem is not second-guessed.
    const stated = await securityReview("", "npm pyonly@3.1.0");
    assert.deepEqual([stated.error, /npm has no release pyonly@3\.1\.0/.test(stated.reason)], ["package_not_found", true]);
  });
  await registries(["PyPI pyonly 3.1.0"], async () => {
    const r = await securityReview("", "absent@1.0.0");
    assert.deepEqual([r.error, /no release|Neither/.test(r.reason)], ["ecosystem_needed", false], "a registry that did not answer has not said there is no such release");
  }, ["PyPI"]);
});

test("a Maven coordinate is read with @ as with a colon, and other spellings say what is missing", async () => {
  const maven = (name: string, version: string) => [{ ecosystem: "Maven", name, version }];
  assert.deepEqual(parsePackages("org.example.lib:core-api@2.1.0"), maven("org.example.lib:core-api", "2.1.0"));
  assert.deepEqual(parsePackages("Is example-io:example-io@2.6 vulnerable?"), maven("example-io:example-io", "2.6"));
  assert.deepEqual(parsePackages("pkg:maven/org.example/core@1.0.1"), maven("org.example:core", "1.0.1"));
  assert.deepEqual(parsePackages("pkg:npm/%40scope/name@1.2.3"), [{ ecosystem: "npm", name: "@scope/name", version: "1.2.3" }]);
  assert.deepEqual(parsePackages("npm:lodash@4.17.15"), [{ ecosystem: "npm", name: "lodash", version: "4.17.15" }]);
  await registries([], async (osv) => {
    for (const t of ["maven core-api@2.1.0", "vendor/library@7.4.1"]) {
      const r = await securityReview("", t);
      assert.deepEqual([r.verdict, r.error, osv.length], ["insufficient_input", "ecosystem_needed", 0], t);
    }
  });
});
