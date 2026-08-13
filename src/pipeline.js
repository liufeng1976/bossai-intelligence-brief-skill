import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { collectAll } from "./collectors.js";
import { prepareCandidates, classifyCandidates, applyLlmReview } from "./triage.js";
import { buildBriefResult, renderMarkdown, buildPushPayload } from "./report.js";
import { pushWebhook } from "./notifier.js";

export async function runPipeline({ config, outputDir, fixturePath, push = false, env = process.env, now = new Date(), fetchImpl = fetch }) {
  const startedAt = now.toISOString();
  const fixtureItems = fixturePath ? await loadFixture(fixturePath) : null;
  const collection = await collectAll(config, {
    fixtureItems,
    fetchImpl,
    timeoutMs: 20000,
  });

  const candidates = prepareCandidates(collection.items, config, now);
  const initial = classifyCandidates(candidates, config);
  const reviewed = await applyLlmReview(initial, config, env, fetchImpl);
  const finishedAt = new Date().toISOString();
  const securityWarnings = [];
  if (env.NODE_TLS_REJECT_UNAUTHORIZED === "0") {
    securityWarnings.push("NODE_TLS_REJECT_UNAUTHORIZED=0 is disabling TLS certificate verification on this machine. Remove this environment setting before production use.");
  }

  const result = buildBriefResult({
    config,
    classified: reviewed.classified,
    sourceResults: collection.sources,
    llm: reviewed.llm,
    startedAt,
    finishedAt,
    securityWarnings,
  });

  const target = path.resolve(outputDir);
  await mkdir(target, { recursive: true });
  const files = {
    markdown: path.join(target, "brief.md"),
    json: path.join(target, "brief.json"),
    manifest: path.join(target, "manifest.json"),
  };

  await writeFile(files.markdown, renderMarkdown(result), "utf8");
  await writeFile(files.json, `${JSON.stringify(result, null, 2)}\n`, "utf8");

  const notification = push
    ? await pushWebhook(buildPushPayload(result), config, env, fetchImpl)
    : { attempted: false, ok: false, reason: "not requested" };

  const status = getRunStatus(result.stats);

  const manifest = {
    ok: true,
    status,
    allSourcesSucceeded: status === "complete",
    version: 1,
    generatedAt: result.meta.generatedAt,
    fixtureMode: Boolean(fixturePath),
    outputs: files,
    stats: result.stats,
    llm: result.meta.llm,
    notification,
    sources: collection.sources,
  };
  await writeFile(files.manifest, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

  return { result, manifest, files };
}

async function loadFixture(fixturePath) {
  const absolute = path.resolve(fixturePath);
  const raw = await readFile(absolute, "utf8");
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error(`Fixture ${absolute} must contain a JSON array.`);
  return parsed;
}

function getRunStatus(stats) {
  if (stats.sourcesFailed === 0) return "complete";
  if (stats.sourcesSucceeded === 0) return "failed";
  return "partial";
}
