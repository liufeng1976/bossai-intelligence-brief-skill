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

test("normalizeConfig rejects non-string and empty topics", () => {
  for (const topic of [123, null, { name: "AI" }]) {
    assert.throws(
      () => normalizeConfig({ topics: [topic], sources: [{ id: "hn", type: "hackernews" }] }),
      /Topic #1.*must be a string/,
    );
  }

  assert.throws(
    () => normalizeConfig({ topics: ["   "], sources: [{ id: "hn", type: "hackernews" }] }),
    /Topic #1.*must not be empty/,
  );
});

test("normalizeConfig accepts only HTTP(S) source URLs", () => {
  for (const url of [123, null]) {
    assert.throws(
      () => normalizeConfig({
        topics: ["AI"],
        sources: [{ id: "rss", type: "rss", url }],
      }),
      /Source rss url must be an HTTP\(S\) URL string/,
    );
  }

  for (const url of ["file:///tmp/feed.xml", "ftp://example.com/feed", "not-a-url"]) {
    assert.throws(
      () => normalizeConfig({
        topics: ["AI"],
        sources: [{ id: "rss", type: "rss", url }],
      }),
      /Source rss url must (use HTTP or HTTPS|be a valid HTTP\(S\) URL)/,
    );
  }

  assert.throws(
    () => normalizeConfig({
      topics: ["AI"],
      sources: [{ id: "hn", type: "hackernews", url: "file:///tmp/stories.json" }],
    }),
    /Source hn url must use HTTP or HTTPS/,
  );
});

test("normalizeConfig validates every fallback URL", () => {
  const createConfig = (fallbackUrls) => ({
    topics: ["AI"],
    sources: [{
      id: "rss",
      type: "rss",
      url: "https://example.com/feed",
      fallbackUrls,
    }],
  });

  assert.throws(() => normalizeConfig(createConfig("https://fallback.example/feed")), /fallbackUrls must be an array/);
  assert.throws(() => normalizeConfig(createConfig([42])), /fallbackUrls\[0\].*URL string/);
  assert.throws(() => normalizeConfig(createConfig(["file:///tmp/feed.xml"])), /fallbackUrls\[0\].*HTTP or HTTPS/);

  const config = normalizeConfig(createConfig([
    " http://fallback.example/feed ",
    "https://backup.example/feed",
  ]));
  assert.deepEqual(config.sources[0].fallbackUrls, [
    "http://fallback.example/feed",
    "https://backup.example/feed",
  ]);
});

test("normalizeConfig requires at least one enabled source", () => {
  assert.throws(
    () => normalizeConfig({
      topics: ["AI"],
      sources: [
        { id: "hn", type: "hackernews", enabled: false },
        { id: "rss", type: "rss", url: "https://example.com/feed", enabled: false },
      ],
    }),
    /at least one enabled source/,
  );

  assert.throws(
    () => normalizeConfig({
      topics: ["AI"],
      sources: [{ id: "hn", type: "hackernews", enabled: "false" }],
    }),
    /enabled must be a boolean/,
  );

  const config = normalizeConfig({
    topics: ["AI"],
    sources: [
      { id: "disabled", type: "hackernews", enabled: false },
      { id: "enabled", type: "hackernews" },
    ],
  });
  assert.equal(config.sources.filter((source) => source.enabled).length, 1);
});

test("normalizeConfig rejects invalid numeric fields instead of coercing or clamping", () => {
  const cases = [
    { label: "lookbackHours", apply: (config, value) => { config.lookbackHours = value; }, values: ["24", 0, 169, 1.5] },
    { label: "maxItems", apply: (config, value) => { config.maxItems = value; }, values: ["60", 4, 501, 5.5] },
    { label: "mustReadCount", apply: (config, value) => { config.mustReadCount = value; }, values: ["5", 0, 31, 1.5] },
    { label: "quickReadCount", apply: (config, value) => { config.quickReadCount = value; }, values: ["12", 0, 101, 1.5] },
    { label: "Source hn weight", apply: (config, value) => { config.sources[0].weight = value; }, values: ["1", 0, 5.1] },
    { label: "Source hn limit", apply: (config, value) => { config.sources[0].limit = value; }, values: ["30", 0, 101, 1.5] },
    { label: "llm.timeoutMs", apply: (config, value) => { config.llm = { timeoutMs: value }; }, values: ["45000", 4999, 120001, 5000.5] },
    { label: "notification.timeoutMs", apply: (config, value) => { config.notification = { timeoutMs: value }; }, values: ["15000", 999, 60001, 1000.5] },
  ];

  for (const { label, apply, values } of cases) {
    for (const value of values) {
      const input = { topics: ["AI"], sources: [{ id: "hn", type: "hackernews" }] };
      apply(input, value);
      assert.throws(() => normalizeConfig(input), new RegExp(label.replace(".", "\\.")));
    }
  }
});

test("normalizeConfig preserves valid numeric values including boundary values", () => {
  const config = normalizeConfig({
    topics: ["AI"],
    lookbackHours: 1,
    maxItems: 500,
    mustReadCount: 30,
    quickReadCount: 100,
    llm: { timeoutMs: 5000 },
    notification: { timeoutMs: 60000 },
    sources: [{
      id: "hn",
      type: "hackernews",
      weight: 1.25,
      limit: 100,
    }],
  });

  assert.equal(config.lookbackHours, 1);
  assert.equal(config.maxItems, 500);
  assert.equal(config.mustReadCount, 30);
  assert.equal(config.quickReadCount, 100);
  assert.equal(config.sources[0].weight, 1.25);
  assert.equal(config.sources[0].limit, 100);
  assert.equal(config.llm.timeoutMs, 5000);
  assert.equal(config.notification.timeoutMs, 60000);
});
