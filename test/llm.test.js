import test from "node:test";
import assert from "node:assert/strict";
import { applyLlmReview } from "../src/triage.js";

function config(enabled) {
  return {
    language: "en",
    topics: ["AI"],
    mustReadCount: 1,
    quickReadCount: 1,
    llm: { enabled, timeoutMs: 45000 },
  };
}

function initialClassification() {
  return {
    mustRead: [{ fingerprint: "a", tier: "MUST_READ", title: "A" }],
    quickRead: [{ fingerprint: "b", tier: "QUICK_READ", title: "B" }],
    skipped: [{ fingerprint: "c", tier: "SKIP", title: "C" }],
  };
}

test("applyLlmReview reports disabled when semantic review is not requested", async () => {
  const classified = initialClassification();
  const result = await applyLlmReview(
    classified,
    config(false),
    { BOSSAI_LLM_API_KEY: "must-not-be-read" },
    async () => assert.fail("Skill must not call a model Provider"),
  );

  assert.strictEqual(result.classified, classified);
  assert.deepEqual(result.llm, { used: false, reason: "disabled" });
});

test("applyLlmReview never consumes Provider credentials and delegates semantic review to BossAI OS", async () => {
  const classified = initialClassification();
  const result = await applyLlmReview(
    classified,
    config(true),
    {
      BOSSAI_LLM_API_KEY: "provider-key-that-must-be-ignored",
      BOSSAI_LLM_BASE_URL: "https://provider.example/v1",
      BOSSAI_LLM_MODEL: "provider-model",
    },
    async () => assert.fail("Skill must not call a model Provider"),
  );

  assert.strictEqual(result.classified, classified);
  assert.deepEqual(result.llm, {
    used: false,
    reason: "bossai-os-governed-ai-required",
  });
});
