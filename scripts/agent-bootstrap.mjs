#!/usr/bin/env node
import { cp, mkdir, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const options = parseOptions(process.argv.slice(2));
const agent = String(options.agent || "").toLowerCase();
const supported = new Set(["openclaw", "hermes", "claude", "codex"]);
if (!supported.has(agent)) {
  fail("--agent must be one of: openclaw, hermes, claude, codex.");
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
await requireDirectory(path.join(root, "skill"), `Skill source is missing: ${path.join(root, "skill")}`);
await verifyRuntime();
await runNpm(["test"], root);
await runNpm(["run", "demo"], root);

const targetRoot = options.target
  ? path.resolve(options.target)
  : resolveAgentSkillsRoot(agent, options.workspace);
const destination = path.join(targetRoot, "bossai-intelligence-brief");
await mkdir(destination, { recursive: true });
await cp(path.join(root, "skill"), destination, { recursive: true, force: true });
await writeFile(
  path.join(destination, "config.json"),
  `${JSON.stringify({
    skillHome: root,
    installedAt: new Date().toISOString(),
    agent,
  }, null, 2)}\n`,
  "utf8",
);

process.stdout.write(`${JSON.stringify({
  ok: true,
  agent,
  skillHome: root,
  destination,
  verified: ["npm test", "npm run demo"],
  permissions: {
    default: ["public_network_read", "local_output_write"],
    optional: ["configured_llm_api_post", "configured_webhook_post"],
  },
  note: "Installed the Skill only. No scheduler, webhook, environment variable, login, or external write action was configured.",
}, null, 2)}\n`);

function resolveAgentSkillsRoot(agentName, workspace) {
  if (workspace) {
    const base = path.resolve(workspace);
    if (agentName === "openclaw") return path.join(base, "skills");
    return path.join(base, `.${agentName}`, "skills");
  }
  return path.join(os.homedir(), `.${agentName}`, "skills");
}

async function verifyRuntime() {
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 20 || (major === 20 && minor < 11)) {
    fail(`Node.js 20.11 or newer is required; current version is ${process.versions.node}.`);
  }
}

function runNpm(args, cwd) {
  if (process.platform === "win32") {
    const npmCli = path.join(path.dirname(process.execPath), "node_modules", "npm", "bin", "npm-cli.js");
    return runCommand(process.execPath, [npmCli, ...args], cwd);
  }
  return runCommand("npm", args, cwd);
}

function runCommand(command, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      stdio: "inherit",
      shell: false,
    });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} ${args.join(" ")} failed with exit code ${code}.`));
    });
  });
}

function parseOptions(tokens) {
  const output = {};
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (!token?.startsWith("--")) fail(`Unexpected argument: ${token || ""}`);
    const key = token.slice(2);
    const value = tokens[index + 1];
    if (!value || value.startsWith("--")) fail(`--${key} requires a value.`);
    output[key] = value;
    index += 1;
  }
  return output;
}

async function requireDirectory(value, message) {
  try {
    const info = await stat(value);
    if (!info.isDirectory()) fail(message);
  } catch {
    fail(message);
  }
}

function fail(message) {
  process.stderr.write(`${JSON.stringify({ ok: false, error: message }, null, 2)}\n`);
  process.exit(1);
}
