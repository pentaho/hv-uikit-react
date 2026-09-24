/**
 * HVUIKIT-7481 — Tier 1 checks for the component-context pipeline.
 *
 * These test that the machinery works: that authored guidance survives the chain
 * from `<C>.doc.ts` to what the CLI serves, that nothing leaks to consumers, and
 * that the output cannot mislead. They do NOT test whether the context helps an
 * agent — that is HVUIKIT-7482.
 *
 * Node's built-in runner, so this adds no dependency:
 *   npm run spike:describe   # build the index first
 *   npm run spike:test
 *
 * Most assertions read the generated index or call `render()` in process. Only
 * the CLI-contract suite spawns the CLI, which costs ~4s a call.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { before, describe as suite, test } from "node:test";

import { score, scoreFile } from "../../apps/agent-baseline/baseline/score.ts";
import { createClassChecker } from "../../packages/cli/src/classes.js";
import { validateSource } from "../../packages/cli/src/validate.js";
import { describe as describeComponent } from "./describe.ts";
import { render, shortType } from "./render.ts";

const DESCRIPTIONS = "packages/cli/src/descriptions";
const CLI = "packages/cli/src/index.js";
const GRID_DOC = "packages/core/src/Grid/Grid.doc.ts";

const served = (name: string, dense = false) =>
  fs.readFileSync(
    path.join(DESCRIPTIONS, `${name}${dense ? ".dense" : ""}.md`),
    "utf8",
  );

before(() => {
  assert.ok(
    fs.existsSync(`${DESCRIPTIONS}/index.json`),
    "index missing — run `npm run spike:describe` first",
  );
});

suite("chain integrity", () => {
  // Facts authored in a `.doc.ts` that cannot be derived from the source.
  // Losing any of these between the doc file and the CLI is a silent regression:
  // every other gate stays green while the agent gets worse context.
  const facts = [
    ["HvGrid", "silently does nothing", "sx is accepted but dropped"],
    ["HvGrid", "zeroMinWidth", "removed prop"],
    ["HvGrid", "size={{ xs: 12", "migration for removed breakpoints"],
    ["HvButton", "aria-label", "icon-only buttons need an accessible name"],
    ["HvButton", "tab order", "disabled buttons leave the tab order"],
    ["HvDrawer", "exit transition", "closing is asynchronous"],
    ["HvSelect", "HvDropDownMenu", "pointer to the right component"],
  ];

  for (const [name, needle, why] of facts) {
    test(`${name}: ${why}`, () => {
      assert.ok(served(name).includes(needle), "missing from full output");
      assert.ok(
        served(name, true).includes(needle),
        "missing from dense output — dense dropped a fact the full output carries",
      );
    });
  }
});

suite("schema", () => {
  test("rejects a decision status outside the allowed set", () => {
    const original = fs.readFileSync(GRID_DOC, "utf8");
    try {
      fs.writeFileSync(
        GRID_DOC,
        original.replace('status: "current"', 'status: "not-a-status"'),
      );
      let rejected = false;
      try {
        execFileSync("npx", ["tsc", "--noEmit"], { stdio: "pipe" });
      } catch {
        rejected = true;
      }
      assert.ok(
        rejected,
        "tsc accepted an invalid status — schema not enforced",
      );
    } finally {
      fs.writeFileSync(GRID_DOC, original);
    }
  });
});

suite("archived decisions", () => {
  test("are hidden from both densities", async () => {
    const original = fs.readFileSync(GRID_DOC, "utf8");
    try {
      // flip the first decision to archived and mark it so we can look for it
      fs.writeFileSync(
        GRID_DOC,
        original
          .replace(
            'change: "Wraps `@mui/material/Grid` instead of `GridLegacy`."',
            'change: "ARCHIVED_MARKER"',
          )
          .replace('status: "current"', 'status: "archived"'),
      );
      const full = await render("Grid");
      const dense = await render("Grid", { dense: true });
      assert.ok(
        !full.md.includes("ARCHIVED_MARKER"),
        "leaked into full output",
      );
      assert.ok(
        !dense.md.includes("ARCHIVED_MARKER"),
        "leaked into dense output",
      );
    } finally {
      fs.writeFileSync(GRID_DOC, original);
    }
  });
});

suite("packaging", () => {
  test("doc files never reach consumers", () => {
    const listing = execFileSync(
      "npm",
      ["pack", "--dry-run", "-w", "@pentaho/uikit-react-core"],
      { encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] },
    );
    assert.ok(!/\.doc\./.test(listing), "a .doc file is being published");
  });

  test("the doc schema is not part of the public API", () => {
    const index = fs.readFileSync("packages/core/src/index.ts", "utf8");
    assert.ok(!index.includes("types/doc"));
  });
});

suite("output cannot mislead", () => {
  test("no dense type is shortened without a marker", async () => {
    // The invariant is not "short" — it is "never silently shortened". A complete
    // list of 19 legal variants is long and honest; a name cut at 24 characters
    // reads as the real signature and is not. Checking length alone conflates the
    // two, so compare each rendered type against the full value it came from.
    const offenders: string[] = [];
    for (const name of ["Grid", "Button", "Select", "Typography", "Tooltip"]) {
      const d = await describeComponent(name);
      for (const p of d.props) {
        const rendered = shortType(p.type, p.values);
        const full = p.values?.length ? p.values.join("|") : (p.type ?? "?");
        if (rendered !== full && !rendered.includes("…"))
          offenders.push(`${d.name}.${p.name}: ${rendered}`);
      }
    }
    assert.deepEqual(offenders, []);
  });

  test("every indexed component has both variants on disk", () => {
    const index = JSON.parse(
      fs.readFileSync(`${DESCRIPTIONS}/index.json`, "utf8"),
    );
    assert.ok(index.length > 0, "index is empty");
    for (const entry of index) {
      assert.ok(
        fs.existsSync(path.join(DESCRIPTIONS, entry.file)),
        `${entry.name}: missing ${entry.file}`,
      );
      assert.ok(
        fs.existsSync(
          path.join(DESCRIPTIONS, entry.file.replace(/\.md$/, ".dense.md")),
        ),
        `${entry.name}: missing dense variant`,
      );
    }
  });
});

suite("index freshness", () => {
  test("committed output matches a fresh render", async () => {
    for (const name of ["Grid", "Button", "Drawer"]) {
      const { md } = await render(name);
      assert.equal(
        served(`Hv${name}`),
        md,
        `Hv${name}: committed index is stale — re-run \`npm run spike:describe\``,
      );
    }
  });
});

suite("cli contract", () => {
  const run = (args: string[]): number | undefined => {
    try {
      execFileSync("node", [CLI, "describe", ...args], { stdio: "pipe" });
      return 0;
    } catch (e) {
      return (e as { status?: number }).status;
    }
  };

  test("a known component succeeds", () => assert.equal(run(["Grid"]), 0));
  test("an unknown component fails", () =>
    assert.equal(run(["Nonexistent"]), 1));
  test("an ambiguous prefix fails rather than guessing", () =>
    assert.equal(run(["Butt"]), 1));
});

suite("off-system scorer", () => {
  const FIXTURES = "apps/agent-baseline/baseline/fixtures";

  test("on-system code scores zero", async () => {
    const { total, findings } = await score([`${FIXTURES}/on-system.tsx`]);
    assert.equal(total, 0, `false positives: ${JSON.stringify(findings)}`);
  });

  test("off-system code is caught in every category", async () => {
    const { byCategory } = await score([`${FIXTURES}/off-system.tsx`]);
    // each category must fire, otherwise a whole class of departure is invisible
    for (const c of [
      "raw-color",
      "raw-spacing",
      "raw-element",
      "dead-class",
      "unsupported",
      "stale-api",
    ])
      assert.ok(byCategory[c] > 0, `category never fired: ${c}`);
  });

  test("stale-api is counted separately from missing context", async () => {
    const { byCategory } = await score([`${FIXTURES}/off-system.tsx`]);
    // conflating the two would overstate what better context can fix
    assert.ok(byCategory["stale-api"] > 0);
    assert.ok(byCategory["raw-element"] > 0);
  });

  test("prose mentioning a dimension is not hardcoded spacing", () => {
    // The scorer reads every string in the file. A description saying "24px
    // gutters" is text the component never renders as spacing, and counting it
    // inflates a score with prose. A literal that *is* a dimension still counts.
    const f = `${FIXTURES}/dimension-prose.tsx`;
    const spacing = (src: string) => {
      fs.writeFileSync(f, src);
      try {
        return scoreFile(f).filter((x) => x.category === "raw-spacing").length;
      } finally {
        fs.unlinkSync(f);
      }
    };
    assert.equal(
      spacing('export const brief = "a layout with 24px gutters";\n'),
      0,
    );
    assert.equal(
      spacing('export const C = () => <div style={{ padding: "24px" }} />;\n'),
      1,
    );
    assert.equal(
      spacing('export const C = () => <div style={{ margin: "0 16px" }} />;\n'),
      1,
    );
  });

  test("a token with a fallback is not a raw colour", () => {
    const f = `${FIXTURES}/token-fallback.tsx`;
    fs.writeFileSync(
      f,
      'export const s = { color: "var(--uikit-colors-negative, #c62828)" };\n',
    );
    try {
      assert.deepEqual(scoreFile(f), []);
    } finally {
      fs.unlinkSync(f);
    }
  });

  test("utility classes are not hardcoded spacing", () => {
    const f = `${FIXTURES}/utility-class.tsx`;
    fs.writeFileSync(f, 'export const C = () => <div className="h-24px" />;\n');
    try {
      assert.deepEqual(scoreFile(f), []);
    } finally {
      fs.unlinkSync(f);
    }
  });
});

suite("uikit-cli init --agents", () => {
  const TMP = "apps/agent-baseline/baseline/.init-tmp";

  const run = (args: string[]): number | undefined => {
    try {
      execFileSync("node", [CLI, "init", ...args], { stdio: "pipe" });
      return 0;
    } catch (e) {
      return (e as { status?: number }).status;
    }
  };

  test("writes both files into an empty project", () => {
    fs.rmSync(TMP, { recursive: true, force: true });
    fs.mkdirSync(TMP, { recursive: true });
    try {
      assert.equal(run(["--agents", "--dir", TMP]), 0);
      assert.ok(fs.existsSync(`${TMP}/AGENTS.md`));
      assert.ok(fs.existsSync(`${TMP}/.uikit/components.md`));
      // the context must carry authored gotchas, not just props
      assert.match(
        fs.readFileSync(`${TMP}/.uikit/components.md`, "utf8"),
        /silently does nothing/,
      );
    } finally {
      fs.rmSync(TMP, { recursive: true, force: true });
    }
  });

  test("is idempotent and preserves the project's own content", () => {
    fs.rmSync(TMP, { recursive: true, force: true });
    fs.mkdirSync(TMP, { recursive: true });
    try {
      fs.writeFileSync(`${TMP}/AGENTS.md`, "# My App\n\nOur own rules.\n");
      run(["--agents", "--dir", TMP]);
      const first = fs.readFileSync(`${TMP}/AGENTS.md`, "utf8");
      run(["--agents", "--dir", TMP]);
      const second = fs.readFileSync(`${TMP}/AGENTS.md`, "utf8");

      assert.equal(second, first, "re-running changed the file");
      assert.match(second, /Our own rules/, "project content was lost");
      assert.equal(
        second.match(/uikit-cli:start/g)?.length,
        1,
        "block was duplicated",
      );
    } finally {
      fs.rmSync(TMP, { recursive: true, force: true });
    }
  });

  test("refuses a missing directory rather than creating one", () =>
    assert.equal(
      run(["--agents", "--dir", "scripts/spike/does-not-exist"]),
      1,
    ));

  test("does nothing without --agents", () =>
    assert.equal(run(["--dir", "."]), 1));
});

suite("validate: rules derive from the types", () => {
  const enums = (): Record<string, Record<string, string[]>> =>
    JSON.parse(fs.readFileSync(path.join(DESCRIPTIONS, "enums.json"), "utf8"));

  const check = (src: string) => validateSource(src, enums());

  test("accepts a value the type allows", () =>
    assert.deepEqual(check(`<HvButton variant="secondarySubtle" />`), []));

  test("rejects a near-miss and names the correction", () => {
    // The exact failure a transcribed list produces: `Sutle` for `Subtle`.
    // Derived values cannot contain it, so the typo lands on the code being
    // checked rather than on the checker.
    const [f] = check(`<HvButton variant="secondarySutle" />`);
    assert.equal(f.value, "secondarySutle");
    assert.equal(f.suggestion, "secondarySubtle");
  });

  test("reports each occurrence at its own line", () => {
    // Locating the attribute by searching the whole file reported every repeat
    // of the same mistake at the line of the first one.
    const src = [
      `<HvButton variant="nope" />`,
      "",
      `<HvButton variant="nope" />`,
      `<HvButton`,
      `  size="nope"`,
      `  variant="nope"`,
      `/>`,
    ].join("\n");
    assert.deepEqual(
      check(src).map((f) => `${f.prop}@${f.line}`),
      ["variant@1", "variant@3", "size@5", "variant@6"],
    );
  });

  test("skips values it cannot know", () =>
    // `variant={x}` is not a literal. Reporting it would be a guess, and a
    // linter that guesses gets turned off.
    assert.deepEqual(check(`<HvButton variant={x} />`), []));

  test("ignores props with no declared value set", () =>
    assert.deepEqual(check(`<HvButton className="anything" />`), []));

  test("no rule is written by hand", () => {
    // Structural guard for the decision: if a legal value ever appears as a
    // literal in the command, it can drift from the type that defines it.
    const src = fs.readFileSync("packages/cli/src/validate.js", "utf8");
    const all = new Set(
      Object.values(enums()).flatMap((props) => Object.values(props).flat()),
    );
    const transcribed = [...all].filter(
      (v) =>
        v.length > 4 &&
        (src.includes('"' + v + '"') || src.includes("'" + v + "'")),
    );
    assert.deepEqual(transcribed, []);
  });

  test("reports nothing on the repository's own components", () => {
    // 500+ files of shipped code. A false positive here would make the command
    // unusable, and is the specific way a hand-maintained rule set fails.
    const e = enums();
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith(".tsx"))
          for (const f of validateSource(fs.readFileSync(full, "utf8"), e))
            offenders.push(`${full}: ${f.component} ${f.prop}="${f.value}"`);
      }
    };
    walk("packages/core/src");
    assert.deepEqual(offenders, []);
  });
});

suite("validate: utility classes", () => {
  const check = async (source: string, file: string) => {
    const checker = await createClassChecker();
    assert.ok(checker, "no UnoCSS config found");
    return (await checker(source, file)).map((f: { token: string }) => f.token);
  };

  test("judges one file the same as a project", async () =>
    // Namespaces come from the preset's rules, not from surrounding code, so a
    // lone generated file — which is what a baseline arm is — is not let off.
    assert.deepEqual(await check(`<div className="bg-atmo1" />`, "a.tsx"), [
      "bg-atmo1",
    ]));

  test("reports a class that resolves to no CSS", async () =>
    // `bg-atmo1` is a v6 name. It reaches the DOM and styles nothing, and
    // neither the compiler nor the bundler has an opinion about it.
    assert.deepEqual(
      await check(`<div className="bg-bgPage bg-atmo1" />`, "a.tsx"),
      ["bg-atmo1"],
    ));

  test("leaves a semantic class alone", async () =>
    // `nextra-code` is a real class someone wrote; no `nextra-*` utility exists,
    // so the namespace is not one this project generates. Reporting it would
    // make the check unusable in any app with hand-written CSS.
    assert.deepEqual(
      await check(`<div className="flex nextra-code" />`, "a.tsx"),
      [],
    ));

  test("leaves icon utilities alone", async () =>
    // Icon classes are resolved from icon collections when the bundler runs.
    // They never resolve here, so reporting them would be the check failing.
    assert.deepEqual(
      await check(`<div className="i-ph-gear" />`, "a.tsx"),
      [],
    ));

  test("reports a class named where UnoCSS does not look", async () =>
    // UnoCSS scans .tsx and .jsx only. A class map in a .ts module is correct,
    // dead, and silent.
    assert.deepEqual(
      await check(`const M = { ok: "bg-positive" };`, "data.ts"),
      ["bg-positive"],
    ));

  test("does not mistake a CSS value for a class", async () =>
    assert.deepEqual(
      await check(`const s = { display: "inline-flex" };`, "a.ts"),
      [],
    ));

  test("does not mistake a utility definition for a use", async () =>
    // The preset writes `["bg-default", {…}]` — an array element, not a value.
    assert.deepEqual(
      await check(`const rules = [["bg-default", {}]];`, "rules.ts"),
      [],
    ));

  test("reports nothing on the baseline app", async () => {
    // The surface an agent is meant to imitate cannot itself carry dead classes.
    const checker = await createClassChecker();
    assert.ok(checker);
    const offenders: string[] = [];
    const walk = async (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) await walk(full);
        else if (/\.(tsx|ts)$/.test(e.name))
          for (const f of await checker(fs.readFileSync(full, "utf8"), full))
            offenders.push(`${f.file}: ${f.token}`);
      }
    };
    await walk("apps/agent-baseline/src");
    assert.deepEqual(offenders, []);
  });
});
