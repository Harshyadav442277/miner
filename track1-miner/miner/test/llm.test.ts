import { test } from "node:test";
import assert from "node:assert/strict";
import { llmErrorLine, phrase, resetPhraseState, sanitise } from "../src/llm";

/**
 * The generative transport, exercised entirely through an injected fetch. No
 * test here reaches api.groq.com, and the key used below is a fixture string
 * that exists only inside this file.
 */
const FAKE_KEY = "gsk_test_key_that_must_never_be_echoed";

interface Call { model: string; auth: string }

/** Run `fn` with a stubbed fetch and a key, restoring both afterwards. */
async function withGroq(
  stub: (url: string, init: RequestInit, call: Call) => Promise<Response>,
  fn: (calls: Call[]) => Promise<void>,
  key: string | null = FAKE_KEY,
): Promise<void> {
  const realFetch = globalThis.fetch;
  const realKey = process.env.GROQ_API_KEY;
  const realBudget = process.env.LLM_BUDGET_MS;
  const calls: Call[] = [];
  // null is "the variable is not set at all"; "" is "set but empty".
  if (key === null) delete process.env.GROQ_API_KEY;
  else process.env.GROQ_API_KEY = key;
  resetPhraseState();
  globalThis.fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const headers = (init.headers ?? {}) as Record<string, string>;
    const body = JSON.parse(String(init.body ?? "{}")) as { model?: string };
    const call: Call = { model: body.model ?? "", auth: headers.authorization ?? "" };
    calls.push(call);
    return stub(String(input), init, call);
  }) as unknown as typeof globalThis.fetch;
  // AbortSignal.timeout's timer does not hold the event loop open, and a stubbed fetch that never settles
  // holds nothing else, so Node 22 (CI) ended the loop mid-test and cancelled the rest of this file.
  const keepAlive = setInterval(() => {}, 1_000);
  try {
    await fn(calls);
  } finally {
    clearInterval(keepAlive);
    globalThis.fetch = realFetch;
    if (realKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = realKey;
    if (realBudget === undefined) delete process.env.LLM_BUDGET_MS;
    else process.env.LLM_BUDGET_MS = realBudget;
    resetPhraseState();
  }
}

const ok = (content: string): Response =>
  new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });

const REQ = { system: "You label a passage.", user: "Labels: a, b\nThis ticket: hello world" };

test("with no key the model is never reached and the answer is null", async () => {
  await withGroq(
    async () => { throw new Error("must not fetch"); },
    async (calls) => {
      assert.equal(await phrase(REQ), null);
      assert.equal(calls.length, 0);
    },
    null,
  );
});

test("an empty key is treated as no key", async () => {
  await withGroq(
    async () => { throw new Error("must not fetch"); },
    async (calls) => {
      assert.equal(await phrase(REQ), null);
      assert.equal(calls.length, 0);
    },
    "",
  );
});

test("a completion comes back sanitised, and the key rides only in the header", async () => {
  await withGroq(
    async () => ok("**billing** | The user wants to update their card."),
    async (calls) => {
      const out = await phrase(REQ);
      assert.equal(out, "billing | The user wants to update their card.");
      assert.equal(calls.length, 1);
      assert.equal(calls[0]?.auth, `Bearer ${FAKE_KEY}`);
      assert.ok(!String(out).includes(FAKE_KEY));
    },
  );
});

test("a 429 moves to the next model rather than failing the call", async () => {
  await withGroq(
    async (_url, _init, call) =>
      (call.model === "openai/gpt-oss-20b" ? new Response("rate", { status: 429 }) : ok("billing | It is about a card.")),
    async (calls) => {
      assert.equal(await phrase(REQ), "billing | It is about a card.");
      assert.equal(calls.length, 2);
      assert.equal(calls[0]?.model, "openai/gpt-oss-20b");
      assert.notEqual(calls[1]?.model, calls[0]?.model);
    },
  );
});

test("a 500 is retried on the next model the same way", async () => {
  await withGroq(
    async (_url, _init, call) =>
      (call.model === "openai/gpt-oss-20b" ? new Response("boom", { status: 503 }) : ok("a | The passage is about a.")),
    async (calls) => {
      assert.equal(await phrase(REQ), "a | The passage is about a.");
      assert.equal(calls.length, 2);
    },
  );
});

test("every model rate-limited yields null, then a minute of silence", async () => {
  await withGroq(
    async () => new Response("rate", { status: 429 }),
    async (calls) => {
      assert.equal(await phrase(REQ), null);
      assert.equal(calls.length, 3, "all three models are tried once");
      // The cooldown means the next question does not spend three more 429s.
      assert.equal(await phrase({ ...REQ, user: "a different passage entirely" }), null);
      assert.equal(calls.length, 3);
    },
  );
});

test("a transport failure on every model yields null, not a throw", async () => {
  await withGroq(
    async () => { throw new Error(`connect ECONNREFUSED while sending ${FAKE_KEY}`); },
    async () => {
      const out = await phrase(REQ);
      assert.equal(out, null);
    },
  );
});

test("a timeout falls back inside the budget", async () => {
  process.env.LLM_BUDGET_MS = "1600";
  await withGroq(
    async (_url, init) =>
      new Promise<Response>((_resolve, reject) => {
        // Resolve only when the caller's own deadline fires, as a hung host does.
        init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      }),
    async (calls) => {
      const started = Date.now();
      const out = await phrase(REQ);
      const ms = Date.now() - started;
      assert.equal(out, null);
      assert.equal(calls.length, 1, "no second model is started without 1.5s left");
      assert.ok(ms < 2_600, `fell back in ${ms}ms, inside the 1600ms budget plus slack`);
    },
  );
});

test("the same question is answered from cache rather than asked twice", async () => {
  await withGroq(
    async () => ok("billing | The user wants to update their card."),
    async (calls) => {
      assert.equal(await phrase(REQ), "billing | The user wants to update their card.");
      assert.equal(await phrase(REQ), "billing | The user wants to update their card.");
      assert.equal(calls.length, 1);
      // A different passage is a different key.
      await phrase({ ...REQ, user: "Labels: a, b\nThis ticket: something else" });
      assert.equal(calls.length, 2);
    },
  );
});

test("an empty or refusing completion is not an answer", async () => {
  assert.equal(sanitise("   "), null);
  assert.equal(sanitise("I cannot determine the category from this text."), null);
  assert.equal(sanitise("As an AI language model, I do not have opinions."), null);
  await withGroq(
    async () => ok("I'm unable to help with that."),
    async () => { assert.equal(await phrase(REQ), null); },
  );
});

test("markdown is stripped and a long completion is capped at 90 words", async () => {
  assert.equal(sanitise("```\nbilling | x y z\n```"), null);
  assert.equal(sanitise("## Billing\n- The user **wants** a `refund`."), "Billing The user wants a refund.");
  const long = sanitise(`billing | ${"word ".repeat(200)}`);
  assert.ok(long && long.split(" ").length <= 90);
});

test("a malformed body is a fallback, not a crash", async () => {
  await withGroq(
    async () => new Response("not json at all", { status: 200 }),
    async () => { assert.equal(await phrase(REQ), null); },
  );
});

// G209, 2026-10-25: SENTIMENT_ANALYSIS and TEXT_CLASSIFICATION have 300 and 400 ms
// targets that the reasoning models at "low" miss.
test("a fast request makes one non-reasoning attempt, and a second model only after a 429 with time left", async () => {
  const efforts: string[] = [];
  await withGroq(
    async (_u, init) => {
      efforts.push(JSON.parse(String(init.body)).reasoning_effort);
      return new Response("{}", { status: 429 });
    },
    async (calls) => {
      assert.equal(await phrase({ ...REQ, fast: true, deadlineMs: 250 }), null);
      // 2026-11-08: a 429 is one model's quota; the second model has its own, and rejects "none".
      assert.deepEqual(calls.map((c) => c.model), ["qwen/qwen3.8-27b", "openai/gpt-oss-20b"]);
      assert.deepEqual(efforts, ["none", "low"]);
    },
  );
  await withGroq(
    async (_u, _i, call) => (call.model === "qwen/qwen3.8-27b" ? new Response("{}", { status: 429 }) : ok("b | The passage is about b.")),
    async () => {
      assert.equal(await phrase({ ...REQ, fast: true, deadlineMs: 250 }), "b | The passage is about b.");
    },
  );
  // Under 150 ms left after the 429, or a refusal rather than a 429: no second attempt.
  await withGroq(
    async () => new Response("{}", { status: 429 }),
    async (calls) => {
      assert.equal(await phrase({ ...REQ, fast: true, deadlineMs: 100 }), null);
      assert.equal(calls.length, 1);
    },
  );
  await withGroq(
    async () => new Response("{}", { status: 401 }),
    async (calls) => {
      assert.equal(await phrase({ ...REQ, fast: true, deadlineMs: 250 }), null);
      assert.equal(calls.length, 1);
    },
  );
  await withGroq(
    async () => ok("a | The passage is about a."),
    async (calls) => {
      assert.equal(await phrase({ ...REQ, fast: true, deadlineMs: 250 }), "a | The passage is about a.");
      assert.equal(calls.length, 1);
    },
  );
});

test("llmErrorLine: Groq's error code and the JSON flag, never the message", () => {
  const body = JSON.stringify({ error: { code: "json_validate_failed", message: "secret prompt text", failed_generation: "secret reply" } });
  assert.equal(llmErrorLine("qwen/qwen3.8-27b", 400, body, true), "LLM qwen/qwen3.8-27b HTTP 400 code=json_validate_failed json=1");
  const line = llmErrorLine("openai/gpt-oss-120b", 400, JSON.stringify({ error: { code: "Bad Code: secret prompt text" } }), false);
  assert.equal(line, "LLM openai/gpt-oss-120b HTTP 400 code=other json=0");
  assert.equal(llmErrorLine("m", 400, "not json at all, secret", false), "LLM m HTTP 400 code=unparsed json=0");
  assert.equal(llmErrorLine("m", 429, "", false), "LLM m HTTP 429 code=none json=0");
  assert.equal(llmErrorLine("m", 400, JSON.stringify({ error: { message: "x" } }), false), "LLM m HTTP 400 code=none json=0");
});

test("report: the model that answered, then cache, and salvaged when a 400 body supplied the text", async () => {
  const LONG = { ...REQ, long: true, json: true, clean: (s: string) => (s.includes("{") ? s : null) };
  await withGroq(
    async (_u, _i, call) => (call.model === "openai/gpt-oss-120b" ? new Response("{}", { status: 429 }) : ok("{\"verdict\":\"Approve\"}")),
    async () => {
      const report: { via?: string; salvaged?: boolean } = {};
      assert.ok(await phrase({ ...LONG, report }));
      assert.deepEqual(report, { via: "qwen/qwen3.8-27b", salvaged: false });
      const again: { via?: string; salvaged?: boolean } = {};
      assert.ok(await phrase({ ...LONG, report: again }));
      assert.equal(again.via, "cache");
    },
  );
  const failed = JSON.stringify({ error: { code: "json_validate_failed", failed_generation: "{\"verdict\":\"Comment\"} trailing" } });
  await withGroq(
    async () => new Response(failed, { status: 400 }),
    async () => {
      const report: { via?: string; salvaged?: boolean } = {};
      assert.ok(await phrase({ ...LONG, report }));
      assert.deepEqual(report, { via: "openai/gpt-oss-120b", salvaged: true });
    },
  );
  await withGroq(
    async () => new Response("{}", { status: 401 }),
    async () => {
      const report: { via?: string; salvaged?: boolean } = {};
      assert.equal(await phrase({ ...LONG, report }), null);
      assert.deepEqual(report, {});
    },
  );
});

test("a cached long answer survives cooldown without another provider call", async () => {
  let limited = false;
  await withGroq(async () => limited ? new Response("{}", { status: 429 }) : ok("One useful answer."), async calls => {
    const req = { ...REQ, long: true };
    assert.equal(await phrase(req), "One useful answer.");
    limited = true;
    assert.equal(await phrase({ ...req, user: "Different" }), null);
    assert.equal(await phrase(req), "One useful answer.");
    assert.equal(calls.length, 4);
  });
});

test("provider retry-after suppresses another attempt on the same model", async () => {
  await withGroq(async (_, __, c) => c.model === "openai/gpt-oss-120b"
    ? new Response("{}", {status:429,headers:{"retry-after":"120"}}) : ok("Available."),
  async calls => {
    for (const user of ["one","two"]) assert.equal(await phrase({...REQ,user,long:true}), "Available.");
    assert.equal(calls.filter(c => c.model === "openai/gpt-oss-120b").length, 1);
  });
});
