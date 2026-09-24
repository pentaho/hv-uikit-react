import path from "node:path";
import chalk from "chalk";
import { Command } from "commander";
import fs from "fs-extra";

import { createClassChecker } from "./classes.js";
import { __dirname } from "./utils.js";

const ENUMS = `${__dirname}/descriptions/enums.json`;

/**
 * Legal prop values, derived from the component types at build time rather than
 * transcribed here. That is the whole design: a hand-written list drifts from
 * the source it claims to describe, and the drift is invisible — a validator
 * that has misspelled `secondarySubtle` rejects correct, shipped code and looks
 * authoritative doing it. Nothing in this file names a value.
 */
const readEnums = () => fs.readJsonSync(ENUMS, { throws: false }) ?? {};

/** Levenshtein, for "did you mean" on a near-miss. */
function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [
    i,
    ...Array(b.length).fill(0),
  ]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(
        d[i - 1][j] + 1,
        d[i][j - 1] + 1,
        d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
  return d[a.length][b.length];
}

const nearest = (value, legal) => {
  const [best] = legal
    .map((v) => ({ v, d: distance(value.toLowerCase(), v.toLowerCase()) }))
    .toSorted((x, y) => x.d - y.d);
  // Only offer a correction close enough to be a typo rather than a guess.
  return best && best.d <= Math.max(2, Math.round(value.length / 3))
    ? best.v
    : null;
};

const JSX_TAG = /<(Hv[A-Za-z0-9_.]*)((?:\s+[^<>]*?)?)\/?>/g;
const STRING_ATTR = /([A-Za-z][A-Za-z0-9_]*)\s*=\s*"([^"]*)"/g;

/**
 * Check one file's string-literal props against the derived values.
 *
 * Only literal attributes are checked — `variant={x}` is skipped, because the
 * value is not knowable without type information this command does not have.
 * That makes the check sound but not complete: it reports no false positives,
 * and it will miss computed values. A type-aware check belongs in `tsc`, which
 * already catches those.
 */
export function validateSource(source, enums) {
  const findings = [];
  for (const tagMatch of source.matchAll(JSX_TAG)) {
    const [, tag, attrs] = tagMatch;
    const component = tag.split(".")[0];
    const known = enums[component];
    if (!known || !attrs) continue;
    // Where the attributes start: "<" + the tag name. Locating the attribute by
    // searching the whole file instead would report every repeat of the same
    // mistake at the line of the first one.
    const attrsAt = tagMatch.index + 1 + tag.length;
    for (const attrMatch of attrs.matchAll(STRING_ATTR)) {
      const [, prop, value] = attrMatch;
      const legal = known[prop];
      if (!legal || legal.includes(value)) continue;
      const line = source
        .slice(0, attrsAt + attrMatch.index)
        .split("\n").length;
      findings.push({
        line,
        component,
        prop,
        value,
        suggestion: nearest(value, legal),
        legal,
      });
    }
  }
  return findings;
}

const SOURCE = /\.(tsx|jsx|ts|js)$/;

/** Build output is generated from the sources already being checked. */
const IGNORED = new Set([
  "node_modules",
  "dist",
  "build",
  "out",
  "coverage",
  "storybook-static",
]);

function* walk(target) {
  const stat = fs.statSync(target, { throwIfNoEntry: false });
  if (!stat) return;
  if (stat.isFile()) {
    if (SOURCE.test(target)) yield target;
    return;
  }
  for (const entry of fs.readdirSync(target)) {
    if (IGNORED.has(entry) || entry.startsWith(".")) continue;
    yield* walk(path.join(target, entry));
  }
}

export const validateCommand = new Command()
  .name("validate")
  .description(
    "check UI Kit prop values in source files against the component types",
  )
  .argument("[paths...]", "files or directories to check", ["."])
  .action(async (paths) => {
    const enums = readEnums();
    if (!Object.keys(enums).length) {
      console.error(
        chalk.red("No derived prop values found in this uikit-cli build."),
      );
      process.exitCode = 1;
      return;
    }
    const classes = await createClassChecker();

    let files = 0;
    const found = [];
    const classFindings = [];
    for (const target of paths) {
      for (const file of walk(target)) {
        files++;
        const source = fs.readFileSync(file, "utf-8");
        if (classes) classFindings.push(...(await classes(source, file)));
        for (const f of validateSource(source, enums))
          found.push({
            file,
            line: f.line,
            what: `${f.component} ${f.prop}="${f.value}"`,
            hint: f.suggestion
              ? chalk.green(`did you mean "${f.suggestion}"?`)
              : chalk.dim(
                  `legal: ${f.legal.slice(0, 6).join(", ")}${f.legal.length > 6 ? ", …" : ""}`,
                ),
          });
      }
    }

    for (const f of classFindings)
      found.push({
        file: f.file,
        line: f.line,
        what: f.reason === "unscanned" ? `"${f.token}"` : f.token,
        hint: chalk.dim(
          f.reason === "unscanned"
            ? "utility classes here are never generated — UnoCSS only scans .tsx/.jsx"
            : "not a utility class in this preset — it resolves to no CSS",
        ),
      });

    // Class findings are decided only once every file has been read, so sort
    // rather than print as we go: a report that jumps around the tree is harder
    // to work through than one that does not.
    found.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
    for (const f of found)
      console.log(
        `${chalk.dim(`${f.file}:${f.line}`)}  ${chalk.red(f.what)}  ${f.hint}`,
      );

    const scope = classes
      ? `${Object.keys(enums).length} components and the UnoCSS config`
      : `${Object.keys(enums).length} components (no UnoCSS config found — class names unchecked)`;
    console.log(
      chalk.dim(
        `\n  ${files} file${files === 1 ? "" : "s"} checked against ${scope}.`,
      ),
    );
    if (found.length) {
      console.log(
        chalk.red(`  ${found.length} problem${found.length === 1 ? "" : "s"}.`),
      );
      process.exitCode = 1;
    } else {
      console.log(chalk.green("  Nothing to report."));
    }
  });
