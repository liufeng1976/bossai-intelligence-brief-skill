import test from "node:test";
import assert from "node:assert/strict";
import { deduplicateItems, prepareCandidates, classifyCandidates } from "../src/triage.js";

const config = {
  topics: ["AI Agent", "Shopify"],
  lookbackHours: 24,
  maxItems: 20,
  mustReadCount: 1,
  quickReadCount: 1,
};

function item(overrides = {}) {
  return {
    id: "x",
    sourceId: "source",
    sourceLabel: "Source",
    sourceType: "rss",
    sourceWeight: 1,
    sourceTags: [],
    title: "AI Agent workflow for Shopify",
    url: "https://example.com/story",
    summary: "A concrete workflow.",
    publishedAt: "2026-07-12T08:00:00.000Z",
    engagement: { score: 10, comments: 2 },
    ...overrides,
  };
}

test("deduplicateItems removes tracking-url and title duplicates", () => {
  const result = deduplicateItems([
    item(),
    item({ id: "y", url: "https://example.com/story?utm_source=test" }),
    item({ id: "z", url: "https://other.example/story" }),
  ]);
  assert.equal(result.length, 1);
  assert.equal(result[0].fingerprint.length, 16);
});

test("short Latin topics use word boundaries instead of arbitrary substrings", () => {
  const now = new Date("2026-07-12T12:00:00.000Z");
  const aiConfig = { ...config, topics: ["AI"] };
  const [candidate] = prepareCandidates([
    item({ title: "Financial aid policy changes", summary: "College funding", url: "https://example.com/aid" }),
  ], aiConfig, now);
  assert.deepEqual(candidate.matchedTopics, []);
  assert.ok(candidate.score < 20);
});

test("brand topics match versioned tokens", () => {
  const now = new Date("2026-07-12T12:00:00.000Z");
  const brandConfig = { ...config, topics: ["Qwen"] };
  const [candidate] = prepareCandidates([
    item({ title: "Qwen3.5 becomes a daily driver", url: "https://example.com/qwen" }),
  ], brandConfig, now);
  assert.deepEqual(candidate.matchedTopics, ["Qwen"]);
  assert.ok(candidate.score > 35);
});

test("prepareCandidates scores topic matches and classifyCandidates creates three tiers", () => {
  const now = new Date("2026-07-12T12:00:00.000Z");
  const candidates = prepareCandidates([
    item(),
    item({ id: "b", title: "Shopify content automation", url: "https://example.com/b", engagement: { score: 2, comments: 1 } }),
    item({ id: "c", title: "Unrelated gardening note", url: "https://example.com/c", summary: "Plants" }),
  ], config, now);
  assert.equal(candidates.length, 3);
  assert.ok(candidates[0].score > candidates[2].score);

  const tiers = classifyCandidates(candidates, config);
  assert.equal(tiers.mustRead.length, 1);
  assert.equal(tiers.quickRead.length, 1);
  assert.equal(tiers.skipped.length, 1);
  assert.equal(tiers.mustRead[0].tier, "MUST_READ");
});
