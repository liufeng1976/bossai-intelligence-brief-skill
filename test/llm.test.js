import test from "node:test";
import assert from "node:assert/strict";
import { applyLlmReview } from "../src/triage.js";

function llmConfig(overrides = {}) {
  return {
    language: "en",
    topics: ["AI"],
    mustReadCount: 1,
    quickReadCount: 1,
    llm: {
      enabled: true,
      apiKeyEnv: "TEST_LLM_KEY",
      baseUrlEnv: "TEST_LLM_URL",
      modelEnv: "TEST_LLM_MODEL",
      defaultBaseUrl: "https://default.example/v1",
      defaultModel: "default-model",
      timeoutMs: 20,
      ...overrides,
    },
  };
}

function candidate(fingerprint, tier, overrides = {}) {
  return {
    fingerprint,
    title: `Item ${fingerprint}`,
    summary: "A source-backed summary.",
    sourceLabel: "Fixture source",
    score: 40,
    matchedTopics: ["AI"],
    reason: `heuristic ${fingerprint}`,
    tier,
    ...overrides,
  };
}

function initialClassification() {
  return {
    mustRead: [candidate("a", "MUST_READ")],
    quickRead: [candidate("b", "QUICK_READ")],
    skipped: [candidate("c", "SKIP")],
  };
}

function successfulResponse(reviewItems) {
  return new Response(JSON.stringify({
    choices: [{ message: { content: JSON.stringify({ items: reviewItems }) } }],
  }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

test("applyLlmReview skips review when it is disabled", async () => {
  const classified = initialClassification();
  const result = await applyLlmReview(
    classified,
    llmConfig({ enabled: false }),
    { TEST_LLM_KEY: "secret" },
    async () => assert.fail("disabled LLM must not call fetch"),
  );

  assert.strictEqual(result.classified, classified);
  assert.deepEqual(result.llm, { used: false, reason: "disabled" });
});

test("applyLlmReview skips review when the API key is missing", async () => {
  const classified = initialClassification();
  const result = await applyLlmReview(
    classified,
    llmConfig(),
    {},
    async () => assert.fail("LLM without a key must not call fetch"),
  );

  assert.strictEqual(result.classified, classified);
  assert.deepEqual(result.llm, { used: false, reason: "missing TEST_LLM_KEY" });
});

test("applyLlmReview applies a complete valid JSON review and marks it used", async () => {
  const classified = initialClassification();
  let request;
  const fetchImpl = async (url, options) => {
    request = { url, options };
    return successfulResponse([
      { fingerprint: "a", tier: "QUICK_READ", why: "Useful context", contentAngle: "" },
      { fingerprint: "b", tier: "MUST_READ", why: "Most actionable", contentAngle: "Build a checklist" },
      { fingerprint: "c", tier: "SKIP", why: "Low relevance", contentAngle: "" },
    ]);
  };

  const result = await applyLlmReview(classified, llmConfig(), {
    TEST_LLM_KEY: "top-secret-key",
    TEST_LLM_URL: "https://llm.example/v1/",
    TEST_LLM_MODEL: "review-model",
  }, fetchImpl);

  assert.deepEqual(result.llm, { used: true, model: "review-model" });
  assert.equal(result.classified.mustRead[0].fingerprint, "b");
  assert.equal(result.classified.mustRead[0].reason, "Most actionable");
  assert.equal(result.classified.mustRead[0].contentAngle, "Build a checklist");
  assert.equal(result.classified.quickRead[0].fingerprint, "a");
  assert.equal(request.url, "https://llm.example/v1/chat/completions");
  assert.equal(request.options.headers.authorization, "Bearer top-secret-key");
  assert.equal(JSON.parse(request.options.body).model, "review-model");
});

test("applyLlmReview falls back after an HTTP failure and does not mark AI used", async () => {
  const classified = initialClassification();
  const result = await applyLlmReview(
    classified,
    llmConfig(),
    { TEST_LLM_KEY: "secret" },
    async () => new Response("unavailable", { status: 502 }),
  );

  assert.strictEqual(result.classified, classified);
  assert.deepEqual(result.llm, { used: false, reason: "LLM HTTP 502" });
});

test("applyLlmReview falls back after invalid JSON and does not mark AI used", async () => {
  const classified = initialClassification();
  const result = await applyLlmReview(
    classified,
    llmConfig(),
    { TEST_LLM_KEY: "secret" },
    async () => new Response(JSON.stringify({
      choices: [{ message: { content: "not-json" } }],
    }), { status: 200, headers: { "content-type": "application/json" } }),
  );

  assert.strictEqual(result.classified, classified);
  assert.equal(result.llm.used, false);
  assert.match(result.llm.reason, /invalid LLM response/i);
});

test("applyLlmReview rejects incomplete JSON reviews so llm.used remains truthful", async () => {
  const classified = initialClassification();
  const result = await applyLlmReview(
    classified,
    llmConfig(),
    { TEST_LLM_KEY: "secret" },
    async () => successfulResponse([
      { fingerprint: "a", tier: "MUST_READ", why: "Only one item", contentAngle: "Angle" },
    ]),
  );

  assert.strictEqual(result.classified, classified);
  assert.deepEqual(result.llm, { used: false, reason: "invalid LLM review" });
});

test("applyLlmReview times out, preserves fallback tiers, and does not mark AI used", async () => {
  const classified = initialClassification();
  const fetchImpl = async (_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener("abort", () => {
      reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
    }, { once: true });
  });

  const result = await applyLlmReview(
    classified,
    llmConfig({ timeoutMs: 5 }),
    { TEST_LLM_KEY: "secret" },
    fetchImpl,
  );

  assert.strictEqual(result.classified, classified);
  assert.deepEqual(result.llm, { used: false, reason: "timeout" });
});
