import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { loadConfig } from "../src/config.js";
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
