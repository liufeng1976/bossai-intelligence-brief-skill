import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const execFileAsync = promisify(execFile);
const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const npmCommand = process.platform === "win32" ? process.execPath : "npm";
const npmPrefix = process.platform === "win32"
  ? [path.join(path.dirname(process.execPath), "node_modules", "npm", "bin", "npm-cli.js")]
  : [];
const isBootstrapChild = process.env.BOSSAI_INSTALLER_REGRESSION_CHILD === "1";

test("install-skill resolves its source from the script instead of cwd", async (t) => {
  const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "bossai-install-skill-"));
  t.after(() => rm(temporaryRoot, { recursive: true, force: true }));

  const workingDirectory = path.join(temporaryRoot, "unrelated-cwd");
  const target = path.join(temporaryRoot, "agent-skills");
  await mkdir(workingDirectory);

  await execFileAsync(
    process.execPath,
    [path.join(repositoryRoot, "scripts", "install-skill.mjs"), "--target", target],
    { cwd: workingDirectory },
  );

  const destination = path.join(target, "bossai-intelligence-brief");
  const installedConfig = JSON.parse(await readFile(path.join(destination, "config.json"), "utf8"));
  assert.equal(installedConfig.skillHome, repositoryRoot);
  assert.equal((await stat(path.join(destination, "SKILL.md"))).isFile(), true);
});

test("the packed bootstrap installs from an arbitrary cwd without network access", {
  skip: isBootstrapChild ? "bootstrap verification already runs inside this regression test" : false,
  timeout: 120_000,
}, async (t) => {
  const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), "bossai-packed-bootstrap-"));
  t.after(() => rm(temporaryRoot, { recursive: true, force: true }));

  const packResult = await execFileAsync(
    npmCommand,
    [...npmPrefix, "pack", "--json", "--pack-destination", temporaryRoot],
    { cwd: repositoryRoot, maxBuffer: 10 * 1024 * 1024 },
  );
  const [{ filename }] = JSON.parse(packResult.stdout);
  const archive = path.join(temporaryRoot, filename);
  const packageInstallRoot = path.join(temporaryRoot, "package-install");

  await execFileAsync(
    npmCommand,
    [...npmPrefix, "install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund", "--prefix", packageInstallRoot, archive],
    { cwd: temporaryRoot, maxBuffer: 10 * 1024 * 1024 },
  );

  const packageRoot = path.join(
    packageInstallRoot,
    "node_modules",
    "bossai-intelligence-brief-skill",
  );
  const workingDirectory = path.join(temporaryRoot, "unrelated-cwd");
  const target = path.join(temporaryRoot, "codex-skills");
  await mkdir(workingDirectory);

  await execFileAsync(
    process.execPath,
    [path.join(packageRoot, "scripts", "agent-bootstrap.mjs"), "--agent", "codex", "--target", target],
    {
      cwd: workingDirectory,
      env: { ...process.env, BOSSAI_INSTALLER_REGRESSION_CHILD: "1" },
      maxBuffer: 20 * 1024 * 1024,
      timeout: 90_000,
    },
  );

  const destination = path.join(target, "bossai-intelligence-brief");
  const installedConfig = JSON.parse(await readFile(path.join(destination, "config.json"), "utf8"));
  assert.equal(installedConfig.skillHome, packageRoot);
  assert.equal(installedConfig.agent, "codex");
  assert.equal((await stat(path.join(destination, "SKILL.md"))).isFile(), true);
});
