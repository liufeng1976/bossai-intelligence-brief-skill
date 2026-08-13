import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { loadConfig, normalizeConfig } from "../src/config.js";
import { runPipeline } from "../src/pipeline.js";

test("runPipeline produces a deterministic fixture brief", async () => {
  const outputDir = await mkdtemp(path.join(os.tmpdir(), "bossai-brief-"));
  try {
    const config = await loadConfig("examples/demo-config.json");
    const execution = await runPipeline({
      config,
      outputDir,
      fixturePath: "examples/demo-items.json",
      now: new Date("2026-07-12T12:00:00.000Z"),
    });

    assert.equal(execution.manifest.ok, true);
    assert.equal(execution.manifest.status, "complete");
    assert.equal(execution.manifest.allSourcesSucceeded, true);
    assert.equal(execution.manifest.fixtureMode, true);
    assert.equal(execution.result.stats.sourcesConfigured, 4);
    assert.equal(execution.result.stats.sourcesSucceeded, 4);
    assert.equal(execution.result.stats.mustRead, 3);
    assert.ok(execution.result.stats.quickRead > 0);
    assert.ok(execution.result.stats.quickRead <= 4);
    assert.equal(
      execution.result.stats.mustRead + execution.result.stats.quickRead + execution.result.stats.skipped,
      execution.result.stats.collected,
    );
    assert.ok(execution.result.tiers.mustRead[0].url);

    const markdown = await readFile(path.join(outputDir, "brief.md"), "utf8");
    const json = JSON.parse(await readFile(path.join(outputDir, "brief.json"), "utf8"));
    const manifest = JSON.parse(await readFile(path.join(outputDir, "manifest.json"), "utf8"));
    assert.match(markdown, /BossAI 每日情报晨报/);
    assert.equal(json.meta.llm.used, false);
    assert.equal(manifest.notification.reason, "not requested");
  } finally {
    await rm(outputDir, { recursive: true, force: true });
  }
});

test("runPipeline reports partial source health without hiding failures", async () => {
  const outputDir = await mkdtemp(path.join(os.tmpdir(), "bossai-brief-partial-"));
  try {
    const config = normalizeConfig({
      name: "Partial source health",
      topics: ["AI"],
      sources: [
        { id: "working", type: "rss", url: "https://working.example/feed" },
        { id: "failing", type: "rss", url: "https://failing.example/feed" },
      ],
    });
    const xml = `<?xml version="1.0"?><rss><channel><item><title>AI release</title><link>https://example.com/release</link><pubDate>Sun, 12 Jul 2026 11:00:00 GMT</pubDate></item></channel></rss>`;
    const fetchImpl = async (url) => {
      if (String(url).includes("failing")) throw new TypeError("fetch failed");
      return new Response(xml, { status: 200 });
    };

    const execution = await runPipeline({
      config,
      outputDir,
      fetchImpl,
      now: new Date("2026-07-12T12:00:00.000Z"),
    });

    assert.equal(execution.manifest.ok, true);
    assert.equal(execution.manifest.status, "partial");
    assert.equal(execution.manifest.allSourcesSucceeded, false);
    assert.equal(execution.result.stats.sourcesSucceeded, 1);
    assert.equal(execution.result.stats.sourcesFailed, 1);
    assert.equal(execution.manifest.sources.find((source) => source.id === "failing").ok, false);
    assert.match(execution.manifest.sources.find((source) => source.id === "failing").error, /fetch failed/);
  } finally {
    await rm(outputDir, { recursive: true, force: true });
  }
});

test("runPipeline reports failed source health when every source fails", async () => {
  const outputDir = await mkdtemp(path.join(os.tmpdir(), "bossai-brief-failed-"));
  try {
    const config = normalizeConfig({
      name: "Failed source health",
      topics: ["AI"],
      sources: [{ id: "failing", type: "rss", url: "https://failing.example/feed" }],
    });
    const execution = await runPipeline({
      config,
      outputDir,
      fetchImpl: async () => { throw new TypeError("fetch failed"); },
      now: new Date("2026-07-12T12:00:00.000Z"),
    });

    assert.equal(execution.manifest.ok, true);
    assert.equal(execution.manifest.status, "failed");
    assert.equal(execution.manifest.allSourcesSucceeded, false);
    assert.equal(execution.result.stats.sourcesSucceeded, 0);
    assert.equal(execution.result.stats.sourcesFailed, 1);
  } finally {
    await rm(outputDir, { recursive: true, force: true });
  }
});
