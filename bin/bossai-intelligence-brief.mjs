#!/usr/bin/env node
import process from "node:process";
import { loadConfig } from "../src/config.js";
import { runPipeline } from "../src/pipeline.js";

const [command = "help", ...tokens] = process.argv.slice(2);

try {
  if (command === "run") {
    const options = parseOptions(tokens);
    requireOption(options, "config");
    const config = await loadConfig(options.config);
    const output = options.output || "outputs/latest";
    const execution = await runPipeline({
      config,
      outputDir: output,
      fixturePath: options.fixture,
      push: options.push === true,
    });
    printJson({
      ok: true,
      status: execution.manifest.status,
      allSourcesSucceeded: execution.manifest.allSourcesSucceeded,
      command,
      outputs: execution.files,
      stats: execution.result.stats,
      llm: execution.result.meta.llm,
      securityWarnings: execution.result.meta.securityWarnings,
      notification: execution.manifest.notification,
    });
  } else if (command === "validate") {
    const options = parseOptions(tokens);
    requireOption(options, "config");
    const config = await loadConfig(options.config);
    printJson({
      ok: true,
      command,
      name: config.name,
      topics: config.topics,
      enabledSources: config.sources.filter((source) => source.enabled).length,
      llmEnabled: config.llm.enabled,
      notificationEnabled: config.notification.enabled,
    });
  } else if (command === "help" || command === "--help" || command === "-h") {
    process.stdout.write(helpText());
  } else {
    fail(`Unknown command: ${command}`);
  }
} catch (error) {
  fail(error.message, error);
}

function parseOptions(values) {
  const output = {};
  for (let index = 0; index < values.length; index += 1) {
    const token = values[index];
    if (!token.startsWith("--")) throw new Error(`Unexpected argument: ${token}`);
    const key = token.slice(2);
    if (key === "push") {
      output.push = true;
      continue;
    }
    const value = values[index + 1];
    if (!value || value.startsWith("--")) throw new Error(`--${key} requires a value.`);
    output[key] = value;
    index += 1;
  }
  return output;
}

function requireOption(options, key) {
  if (!options[key]) throw new Error(`--${key} is required.`);
}

function printJson(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function fail(message, error) {
  const payload = { ok: false, error: message };
  if (process.env.NODE_ENV !== "production" && error?.stack) payload.stack = error.stack;
  process.stderr.write(`${JSON.stringify(payload, null, 2)}\n`);
  process.exitCode = 1;
}

function helpText() {
  return `BossAI Intelligence Brief Skill\n\nCommands:\n  run --config <file> [--output <dir>] [--fixture <file>] [--push]\n  validate --config <file>\n  help\n\nExamples:\n  npm run demo\n  node bin/bossai-intelligence-brief.mjs validate --config config/sources.example.json\n  node bin/bossai-intelligence-brief.mjs run --config config/sources.example.json --output outputs/latest\n`;
}
