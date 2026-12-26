/*
 * Held-out case runner. Paste into the console of a page on the miner's own origin, then:
 *   const out = await heldout(cases)          // cases: the array in cases.json
 *   const out = await heldout(cases, ids => ids.startsWith("hp"))   // a subset
 * Case: { id, service, path, params, expect, reference, note }
 * expect: one check or a list (all must hold). Checks:
 *   { contains: "a" | ["a","b"] }      text in answer + reason (case ignored)
 *   { notContains: ... }               none of these texts
 *   { field: "a.b.0.c", equals: v }    also notEquals, notNull: true, contains, lte
 *   { field, equals: v, tolerance: 0.01 }          relative difference
 *   { field, from: { url, field }, tolerance }     reference read when the case runs
 * No expect: the case is run and left unjudged (pass: null).
 * Returns [{ id, service, ms, utc, answer, pass, why }]; also kept in window.heldoutResult.
 */
async function heldout(cases, only) {
  const get = (o, path) => String(path).split(".").reduce((v, k) => (v == null ? v : v[k]), o);
  const list = (v) => (Array.isArray(v) ? v : [v]);
  const near = (a, b, tol) => {
    const x = Number(a), y = Number(b);
    return Number.isFinite(x) && Number.isFinite(y) && Math.abs(x - y) <= tol * Math.abs(y);
  };
  const same = (a, b) => {
    if (a == null || b == null) return a == null && b == null;
    if (typeof a === "object" || typeof b === "object") return JSON.stringify(a) === JSON.stringify(b);
    return String(a).toLowerCase() === String(b).toLowerCase();
  };
  const show = (v) => String(JSON.stringify(v === undefined ? null : v)).slice(0, 80);

  async function check(c, body, text) {
    const bad = [];
    if (c.contains !== undefined && !c.field) {
      for (const t of list(c.contains)) if (!text.includes(String(t).toLowerCase())) bad.push(`missing "${t}"`);
    }
    if (c.notContains !== undefined) {
      for (const t of list(c.notContains)) if (text.includes(String(t).toLowerCase())) bad.push(`contains "${t}"`);
    }
    if (!c.field) return bad;
    const got = get(body, c.field);
    let want = c.equals;
    if (c.from) {
      try {
        const r = await fetch(c.from.url, { signal: AbortSignal.timeout(20000) });
        want = get(await r.json(), c.from.field);
      } catch (e) {
        return [...bad, `reference not read: ${e}`];
      }
      if (want == null) return [...bad, "reference not read: field absent"];
    }
    if (c.notNull && got == null) bad.push(`${c.field} is null`);
    if (c.contains !== undefined) {
      for (const t of list(c.contains)) {
        if (!String(JSON.stringify(got)).toLowerCase().includes(String(t).toLowerCase())) bad.push(`${c.field} lacks "${t}"`);
      }
    }
    if (c.lte !== undefined && !(Number(got) <= c.lte)) bad.push(`${c.field}=${show(got)} above ${c.lte}`);
    if ("notEquals" in c && same(got, c.notEquals)) bad.push(`${c.field}=${show(got)}`);
    if ("equals" in c || c.from) {
      const ok = c.tolerance !== undefined && want != null ? near(got, want, c.tolerance) : same(got, want);
      if (!ok) bad.push(`${c.field}=${show(got)} want ${show(want)}`);
    }
    return bad;
  }

  async function one(c) {
    const qs = new URLSearchParams(c.params || {}).toString();
    const utc = new Date().toISOString();
    const t0 = performance.now();
    const out = { id: c.id, service: c.service, ms: 0, utc, answer: "", pass: false, why: "" };
    let body;
    try {
      const r = await fetch(`${c.path}?${qs}`, { cache: "no-store", signal: AbortSignal.timeout(45000) });
      out.ms = Math.round(performance.now() - t0);
      if (!r.ok) return { ...out, why: `HTTP ${r.status}` };
      body = await r.json();
    } catch (e) {
      return { ...out, ms: Math.round(performance.now() - t0), why: `request failed: ${e}` };
    }
    out.answer = String(body.answer ?? "").slice(0, 300);
    if (!c.expect) return { ...out, pass: null, why: "not judged" };
    const text = `${body.answer ?? ""} ${body.reason ?? ""}`.toLowerCase();
    const bad = [];
    for (const x of list(c.expect)) bad.push(...(await check(x, body, text)));
    return { ...out, pass: bad.length === 0, why: bad.join("; ") };
  }

  const todo = cases.filter((c) => !only || only(c.id));
  const out = new Array(todo.length);
  let next = 0;
  window.heldoutDone = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < todo.length) {
      const i = next++;
      out[i] = await one(todo[i]);
      window.heldoutDone++;
    }
  }));
  window.heldoutResult = out;
  return out;
}
