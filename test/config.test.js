import test from "node:test";
import assert from "node:assert/strict";
import { normalizeConfig } from "../src/config.js";

test("normalizeConfig applies safe defaults", () => {
  const config = normalizeConfig({
    topics: ["AI Agent"],
    sources: [{ id: "hn", type: "hackernews" }],
  });

  assert.equal(config.lookbackHours, 24);
  assert.equal(config.mustReadCount, 5);
  assert.equal(config.sources[0].limit, 30);
  assert.equal(config.llm.enabled, false);
  assert.equal(config.notification.enabled, false);
});

test("normalizeConfig rejects duplicate source ids", () => {
  assert.throws(
    () => normalizeConfig({
      topics: ["AI"],
      sources: [
        { id: "same", type: "hackernews" },
        { id: "same", type: "rss", url: "https://example.com/feed" },
      ],
    }),
    /Duplicate source id/,
  );
});

test("normalizeConfig requires a URL for feed sources", () => {
  assert.throws(
    () => normalizeConfig({ topics: ["AI"], sources: [{ id: "rss", type: "rss" }] }),
    /requires url/,
  );
});
