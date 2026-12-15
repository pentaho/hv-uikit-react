#!/usr/bin/env node
// Audits the libraries apps install: every workspace under packages/ (the published ones, and the private ones
// they bundle), through npm's own workspace-scoped audit of this repo's lockfile. The root `npm audit` also
// counts the private apps under apps/ (the docs site, the playground), which never ship.
//
// What it covers: each library's dependencies and peers, optional peers included (terser, an optional peer of
// vite, shows up today). The libraries' devDependencies are left out. It audits the versions this repo's
// lockfile resolves; an app can still pin an older version a library's range allows.
//
// app-shell-vite-plugin also ships copies of the peers apps share (react, react-router-dom, …). The run fails
// unless each bundled copy is the same lockfile entry a library's dependency or peer resolves to, so it's
// audited with them.
//
// Fails on advisories at or above --level that aren't in .github/security/accepted-advisories.json, or whose
// acceptance has expired. An acceptance names the advisory and the package it covers, a reason, and a
// YYYY-MM-DD review date at most a year ahead; anything else fails the run.
// Tests: audit-published.test.mjs.
//
//   node .github/scripts/security/audit-published.mjs [--level high]
import { spawnSync } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  readdirSync,
  readFileSync,
  realpathSync,
} from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const SEVERITIES = ["info", "low", "moderate", "high", "critical"];

/**
 * Sorts npm audit's advisories into blocking, accepted and reported.
 * @returns {{ findings: object[], failed: boolean, stale: string[] }}
 */
export function classify(report, { accepted = [], level, today }) {
  const atLevel = (severity) =>
    SEVERITIES.indexOf(severity) >= SEVERITIES.indexOf(level);
  // one finding per advisory and package: the same advisory through another package is a separate finding
  const byKey = new Map();
  for (const [name, vuln] of Object.entries(report.vulnerabilities)) {
    // the advisories sit on the vulnerable package; string entries only point at other packages
    for (const via of vuln.via.filter((v) => typeof v === "object")) {
      const id = via.url?.split("/").pop() ?? String(via.source);
      byKey.set(`${id} ${name}`, { ...via, id, name });
    }
  }
  const covers = (entry, finding) =>
    entry.id === finding.id && entry.package === finding.name;

  const findings = [...byKey.values()].map((finding) => {
    const acceptance = accepted.find((entry) => covers(entry, finding));
    let status = "report";
    if (atLevel(finding.severity)) {
      if (!acceptance) status = "FAIL: new";
      else if (acceptance.until < today)
        status = `FAIL: accepted until ${acceptance.until}, expired`;
      else status = `accepted until ${acceptance.until}`;
    }
    return { ...finding, status };
  });

  return {
    findings,
    failed: findings.some((f) => f.status.startsWith("FAIL")),
    // acceptances that no longer match an advisory, to remove so the list stays honest
    stale: accepted
      .filter((entry) => !findings.some((finding) => covers(entry, finding)))
      .map((entry) => `${entry.id} (${entry.package})`),
  };
}

/** The longest an acceptance may run before it's reviewed again. */
export const MAX_ACCEPTANCE_DAYS = 366;

/** Throws unless every acceptance has an id, a package, a reason and a real YYYY-MM-DD date within a year. */
export function validateAccepted(file, today) {
  const entries = file?.advisories;
  if (!Array.isArray(entries))
    throw new Error("accepted-advisories.json: `advisories` must be a list");
  const problems = entries.flatMap((entry, i) => {
    const where = `advisories[${i}]${entry?.id ? ` (${entry.id})` : ""}`;
    const out = [];
    if (typeof entry?.id !== "string" || !entry.id) out.push(`${where}: no id`);
    if (typeof entry?.package !== "string" || !entry.package)
      out.push(`${where}: no package`);
    if (typeof entry?.reason !== "string" || !entry.reason.trim())
      out.push(`${where}: no reason`);
    const until = entry?.until;
    const real =
      typeof until === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(until) &&
      !Number.isNaN(Date.parse(`${until}T00:00:00Z`)) &&
      new Date(`${until}T00:00:00Z`).toISOString().startsWith(until);
    if (!real) out.push(`${where}: "until" must be a date as YYYY-MM-DD`);
    const days = (Date.parse(until) - Date.parse(today)) / 86_400_000;
    if (real && days > MAX_ACCEPTANCE_DAYS)
      out.push(`${where}: "until" is more than a year ahead, review it sooner`);
    return out;
  });
  if (problems.length)
    throw new Error(`accepted-advisories.json:\n${problems.join("\n")}`);
  return entries;
}

/** Node's resolution over the lockfile's paths: the nearest node_modules/<name> going up from `from`. */
export function resolveInLock(lock, from, name) {
  for (let dir = from; ; ) {
    const key = `${dir ? `${dir}/` : ""}node_modules/${name}`;
    if (lock[key]) return key;
    if (!dir) return undefined;
    const i = dir.lastIndexOf("/node_modules/");
    dir =
      i >= 0
        ? dir.slice(0, i)
        : dir.includes("/")
          ? dir.slice(0, dir.lastIndexOf("/"))
          : "";
  }
}

/**
 * The bundles that wouldn't be audited: those whose copy (resolved from the plugin, as rollup does) isn't the
 * lockfile entry a library's dependency or peer resolves to, or that npm marks dev-only.
 * @param libraries {{ dir: string, pkg: object }[]}
 */
export function unauditedBundles(lock, pluginDir, bundles, libraries) {
  return bundles.filter((name) => {
    const copy = resolveInLock(lock, pluginDir, name);
    const audited = libraries
      .filter(
        ({ pkg }) => name in { ...pkg.dependencies, ...pkg.peerDependencies },
      )
      .map(({ dir }) => resolveInLock(lock, dir, name));
    return !copy || lock[copy].dev || !audited.includes(copy);
  });
}

/** The packages a rollup config bundles with createEsmBundleConfig("name"). */
export function bundledNames(rollupSource) {
  return [...rollupSource.matchAll(/createEsmBundleConfig\(\s*"([^"]+)"/g)].map(
    (m) => m[1],
  );
}

function main(root = process.cwd()) {
  const args = process.argv.slice(2);
  const level = args.includes("--level")
    ? args[args.indexOf("--level") + 1]
    : "high";
  if (!SEVERITIES.includes(level))
    throw new Error(`--level must be one of ${SEVERITIES.join(", ")}`);

  const readJson = (path) => JSON.parse(readFileSync(join(root, path), "utf8"));
  const libraries = readdirSync(join(root, "packages"))
    .map((name) => `packages/${name}`)
    .filter((dir) => existsSync(join(root, dir, "package.json")))
    .map((dir) => ({ dir, pkg: readJson(`${dir}/package.json`) }));

  const today = new Date().toISOString().slice(0, 10);
  // read first, so a malformed list fails before anything else
  const acceptedPath = ".github/security/accepted-advisories.json";
  const accepted = existsSync(join(root, acceptedPath))
    ? validateAccepted(readJson(acceptedPath), today)
    : [];

  const pluginDir = "packages/app-shell-vite-plugin";
  const rollup = join(root, pluginDir, "rollup.config.js");
  if (existsSync(rollup)) {
    const bundles = bundledNames(readFileSync(rollup, "utf8"));
    if (bundles.length === 0)
      throw new Error(`${rollup}: no createEsmBundleConfig("…") calls found`);
    const lock = readJson("package-lock.json").packages;
    const unaudited = unauditedBundles(lock, pluginDir, bundles, libraries);
    if (unaudited.length)
      throw new Error(
        `app-shell-vite-plugin bundles ${unaudited.join(", ")} from a copy no library depends on, so it isn't audited`,
      );
  }

  const audit = spawnSync(
    "npm",
    [
      "audit",
      "--package-lock-only",
      "--omit",
      "dev",
      "--json",
      // an offline npm answers with an empty report instead of asking the registry: never let it
      "--offline=false",
      "--audit=true",
      ...libraries.flatMap(({ dir }) => ["-w", dir]),
    ],
    { cwd: root, encoding: "utf8" },
  );
  const report = JSON.parse(audit.stdout || "{}");
  // a registry failure answers with an error, not a report: fail rather than pass without auditing
  if (!report.vulnerabilities)
    throw new Error(
      `npm audit gave no report:\n${audit.stdout}${audit.stderr}`,
    );

  const { findings, failed, stale } = classify(report, {
    accepted,
    level,
    today,
  });

  const rows = findings.map(
    (f) =>
      `| ${f.status} | ${f.severity} | ${f.name} ${f.range} | [${f.id}](${f.url}) ${f.title} |`,
  );
  const summary = [
    `### Security audit of what reaches apps (blocking at ${level} and above)`,
    "",
    rows.length
      ? [
          "| Status | Severity | Package | Advisory |",
          "| --- | --- | --- | --- |",
          ...rows,
        ].join("\n")
      : "No advisories reach apps.",
    stale.length
      ? `\nAccepted advisories that no longer apply, remove them from .github/security/accepted-advisories.json: ${stale.join(", ")}`
      : "",
  ].join("\n");

  console.info(summary);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);
  return failed ? 1 : 0;
}

// run as a command (resolving symlinks, or a symlinked path would skip the check and exit 0), not when imported
if (
  process.argv[1] &&
  realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1])
) {
  process.exitCode = main();
}
