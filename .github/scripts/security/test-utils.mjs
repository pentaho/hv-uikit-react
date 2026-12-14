// Runs a security script as a command in a throwaway repo, with a fake `npm` first on PATH that answers from
// FAKE_NPM (a JSON map of a command, such as "audit", to { stdout, stderr, code }), so no test touches the
// network. It fails unless it gets every argument in REQUIRE_ARGS (comma-separated) and, with
// EXPECT_WORKSPACES set, exactly those "-w" workspaces.
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

const FAKE_NPM = `#!/usr/bin/env node
const answers = JSON.parse(process.env.FAKE_NPM);
const args = process.argv.slice(2);
const [command] = args;
const missing = (process.env.REQUIRE_ARGS || "").split(",").filter((arg) => arg && !args.includes(arg));
if (missing.length) { process.stderr.write("fake npm: missing " + missing.join(" ")); process.exit(2); }
// EXPECT_WORKSPACES: the exact "-w" list the command must pass, comma-separated
if (process.env.EXPECT_WORKSPACES) {
  const passed = args.flatMap((arg, i) => (arg === "-w" ? [args[i + 1]] : [])).sort().join(",");
  const expected = process.env.EXPECT_WORKSPACES.split(",").sort().join(",");
  if (passed !== expected) { process.stderr.write("fake npm: workspaces " + passed + ", expected " + expected); process.exit(2); }
}
const answer = answers[command];
if (!answer) { process.stderr.write("fake npm: no answer for " + process.argv.slice(2).join(" ")); process.exit(2); }
process.stdout.write(answer.stdout ?? "");
process.stderr.write(answer.stderr ?? "");
process.exit(answer.code ?? 0);
`;

// the throwaway repos, removed when the test process exits
const created = [];
process.on("exit", () => {
  for (const root of created) rmSync(root, { recursive: true, force: true });
});

/** A throwaway repo: { "path": object | string } files, with a fake npm in .bin. */
export function makeRepo(files) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "security-test-")));
  created.push(root);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(
      join(root, path),
      typeof content === "string" ? content : JSON.stringify(content),
    );
  }
  const bin = join(root, ".bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "npm"), FAKE_NPM);
  chmodSync(join(bin, "npm"), 0o755);
  return root;
}

/** Runs .github/scripts/security/<script> in `root`; returns { code, out }. */
export function run(
  script,
  root,
  { npm, env = {}, args = [], node = [], path = join(here, script) } = {},
) {
  const result = spawnSync(process.execPath, [...node, path, ...args], {
    cwd: root,
    encoding: "utf8",
    env: {
      PATH: `${join(root, ".bin")}:${process.env.PATH}`,
      FAKE_NPM: JSON.stringify(npm ?? {}),
      ...env,
    },
  });
  return { code: result.status, out: result.stdout + result.stderr };
}
