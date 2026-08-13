import { cp, mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const options = parseOptions(process.argv.slice(2));
if (!options.target) fail("--target <agent skills directory> is required.");

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "skill");
await requireDirectory(source, `Skill source is missing: ${source}`);

const destination = path.resolve(options.target, "bossai-intelligence-brief");
await mkdir(destination, { recursive: true });
await cp(source, destination, { recursive: true, force: true });
await writeFile(
  path.join(destination, "config.json"),
  `${JSON.stringify({ skillHome: root, installedAt: new Date().toISOString() }, null, 2)}\n`,
  "utf8",
);

process.stdout.write(`${JSON.stringify({
  ok: true,
  source,
  destination,
  skillHome: root,
  note: "Only Skill files were copied. No services, schedulers, webhooks, or environment variables were changed.",
}, null, 2)}\n`);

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
