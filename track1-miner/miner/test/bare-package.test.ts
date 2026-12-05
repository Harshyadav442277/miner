import { test } from "node:test";
import assert from "node:assert/strict";
import { bareNamedPackage, latestVersion, securityReview } from "../src/securityreview";

test("a package named with its ecosystem and no version is recognised (audit 2026-12-05)", () => {
  assert.deepEqual(bareNamedPackage("Review the security of the npm package lodash"), { ecosystem: "npm", name: "lodash" });
  assert.deepEqual(bareNamedPackage("Is the pypi package requests safe?"), { ecosystem: "PyPI", name: "requests" });
  assert.deepEqual(bareNamedPackage("Check the npm package @babel/core."), { ecosystem: "npm", name: "@babel/core" });
  assert.deepEqual(bareNamedPackage("the package express on npm"), { ecosystem: "npm", name: "express" });
  assert.equal(bareNamedPackage("Review lodash@4.17.15"), null, "a named version is the exact-version path");
  assert.equal(bareNamedPackage("Review the security of github.com"), null);
});

test("the latest version is read from the registry; a registry that does not answer is null", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL | Request) =>
    String(u).includes("registry.npmjs.org") ? Response.json({ version: "4.17.21" })
    : String(u).includes("pypi.org") ? Response.json({ info: { version: "2.32.3" } })
    : new Response("no", { status: 500 })) as typeof fetch;
  try {
    assert.equal(await latestVersion({ ecosystem: "npm", name: "lodash" }), "4.17.21");
    assert.equal(await latestVersion({ ecosystem: "PyPI", name: "requests" }), "2.32.3");
    globalThis.fetch = (async () => new Response("no", { status: 404 })) as typeof fetch;
    assert.equal(await latestVersion({ ecosystem: "npm", name: "nope" }), null);
  } finally { globalThis.fetch = real; }
});

test("a bare package is reviewed at the registry's latest version from OSV, and the answer says which version", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL | Request, init?: RequestInit) => {
    const url = String(u);
    if (url.includes("registry.npmjs.org")) return Response.json({ version: "4.17.21" });
    if (url.includes("/querybatch")) {
      const q = JSON.parse(String(init?.body)).queries[0];
      assert.equal(q.version, "4.17.21");
      return Response.json({ results: [{}] });
    }
    return new Response("no", { status: 500 });
  }) as typeof fetch;
  try {
    const r = await securityReview("Review the security of the npm package lodash");
    assert.equal(r.verdict, "Secure");
    assert.equal(r.version_checked, "4.17.21");
    assert.match(r.reason, /No version was named, so the latest published version, 4\.17\.21, was checked/);
    assert.equal(r.target_kind, "packages");
  } finally { globalThis.fetch = real; }
});

test("a bare package whose registry does not answer is not judged from a model's memory", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = (async () => new Response("down", { status: 503 })) as typeof fetch;
  try {
    const r = await securityReview("Review the security of the npm package lodash");
    assert.equal(r.error, "package_version_unresolved");
    assert.equal(r.verdict, "insufficient_input");
    assert.match(r.reason, /lodash@1\.2\.3/);
  } finally { globalThis.fetch = real; }
});
