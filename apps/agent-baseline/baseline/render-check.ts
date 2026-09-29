/**
 * What only a rendered page can tell you.
 *
 * The static checks each cover a layer: `tsc` rejects wrong props, `validate`
 * rejects class names that generate no CSS, the scorer counts off-system
 * patterns. All three read source, and all three are blind to what the browser
 * actually produced.
 *
 * This spike produced the evidence for that. `bgcolor="atmo1"` — a v6 token in
 * v7 — type-checks, lints, and validates, and the browser discards the
 * declaration it becomes. 28 utility classes reached the DOM and generated
 * nothing. A selected table row looked identical to an unselected one. None of
 * that is visible in source; all of it is one `getComputedStyle` away.
 *
 * So the rendered page is an instrument, not a screenshot for a human to squint
 * at, and it is in two halves:
 *
 * 1. **Accessibility**, which is `axe-core`'s job and not ours. It is the
 *    canonical implementation of WCAG, this repository already runs it under
 *    `@storybook/addon-a11y`, and a hand-rolled substitute was measurably worse
 *    — see `axeFindings` below.
 * 2. **The UI Kit's own failure modes**, which no accessibility rule covers
 *    because they are not accessibility defects. A design token that does not
 *    exist is not a WCAG violation; it is simply a thing that did not happen.
 */
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import axe from "axe-core";
import type { Page } from "playwright";

import { uikitRules, type RenderFinding } from "./rules.ts";

export interface RenderCheckOptions {
  /**
   * Limit every check to one subtree.
   *
   * The review screen renders recorded arm output inside the viewer's own
   * chrome, so an unscoped run mixes two populations: defects in the instrument
   * and defects in the specimen. The `h4` it reports is in
   * `arm3-lookup/1-form-panel.tsx` — agent output, and data. Scoping is what
   * keeps a measurement from being read as a bug.
   */
  scope?: string;
}

export type { RenderFinding };

/**
 * Accessibility, by the canonical implementation.
 *
 * This replaced a hand-rolled contrast check, and the replacement was not a
 * matter of taste. Compared against `axe-core` on the same fixtures, the
 * hand-rolled version was wrong three ways:
 *
 * - **19px bold at 3.5:1** was reported. WCAG counts >=18.66px bold as large
 *   text, so the bar is 3:1 and it passes. A false positive.
 * - **`rgba(0, 0, 0, 0.35)` on white** was missed. The alpha has to be
 *   composited against what is behind it before the ratio means anything. A
 *   false negative.
 * - **Text over a background image** was reported as a definite failure. axe
 *   puts it in `incomplete`, because the answer genuinely cannot be computed.
 *   A false positive, and the worst kind: confident.
 *
 * Each of those is a detail of the specification rather than a bug in the
 * arithmetic, which is the argument for not writing this by hand at all.
 *
 * axe also covers ground the hand-rolled rules never reached — `button-name`
 * catches the icon button with no accessible name, which is one of the defects
 * this spike set out to measure.
 */
async function axeFindings(
  page: Page,
  scope?: string,
): Promise<{
  findings: RenderFinding[];
  /** Checks axe ran but could not decide, e.g. text over a background image. */
  undecided: number;
}> {
  await page.addScriptTag({ content: axe.source });
  const results = await page.evaluate(
    (sel) => window.axe.run(sel ?? document),
    scope,
  );

  const findings = results.violations.flatMap((v) =>
    v.nodes.map((node) => {
      // Contrast carries the numbers that make the finding actionable; every
      // other rule is described well enough by its own help text.
      const data = node.any.find((c) => c.id === "color-contrast")?.data as
        | { contrastRatio?: number; expectedContrastRatio?: string }
        | undefined;
      const detail = data?.contrastRatio
        ? `${data.contrastRatio}:1 against ${data.expectedContrastRatio} required`
        : v.help;
      return { rule: v.id, detail, where: node.target.join(" ") };
    }),
  );

  return {
    findings,
    undecided: results.incomplete.reduce((n, v) => n + v.nodes.length, 0),
  };
}

/**
 * The failure modes axe has no rule for, run inside the page.
 *
 * The rules themselves live in `rules.ts` because the review viewer runs the
 * same ones on arm panels it has already mounted, and two copies could
 * disagree. `page.evaluate` serialises the function by source, which is why
 * that module exports one self-contained function.
 */
const uikitFindings = (page: Page, scope?: string) =>
  page.evaluate(uikitRules, scope);

/** Run every check against a loaded page. */
export async function renderCheck(
  page: Page,
  options: RenderCheckOptions = {},
): Promise<RenderFinding[]> {
  const a11y = await axeFindings(page, options.scope);
  return [...a11y.findings, ...(await uikitFindings(page, options.scope))];
}

const isEntrypoint =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      scope: { type: "string" },
      width: { type: "string", default: "1440" },
      height: { type: "string", default: "900" },
    },
  });
  const [url] = positionals;

  if (!url) {
    console.error(
      "usage: render-check.ts <url> [--scope <selector>] [--width n] [--height n]",
    );
    process.exitCode = 1;
  } else {
    // Imported here rather than at the top: the module is a library first, and
    // importing a browser driver to read its types would be a strange cost.
    const { chromium } = await import("playwright");
    const browser = await chromium.launch();
    const page = await browser.newPage({
      viewport: { width: Number(values.width), height: Number(values.height) },
    });
    await page.goto(url, { waitUntil: "networkidle" });
    const a11y = await axeFindings(page, values.scope);
    const findings = [
      ...a11y.findings,
      ...(await uikitFindings(page, values.scope)),
    ];
    await browser.close();

    for (const f of findings)
      console.info(`  ${f.rule.padEnd(16)} ${f.detail}  ${f.where}`);
    const byRule: Record<string, number> = {};
    for (const f of findings) byRule[f.rule] = (byRule[f.rule] ?? 0) + 1;
    console.info(`\n  ${findings.length} rendered-page findings`);
    for (const [rule, n] of Object.entries(byRule).toSorted())
      console.info(`    ${rule.padEnd(16)} ${n}`);
    // Stated rather than hidden: axe could not decide these, and a check that
    // silently drops them reads as "all clear" when it is not.
    if (a11y.undecided)
      console.info(`  ${a11y.undecided} undecided (axe could not compute)`);
    if (findings.length) process.exitCode = 1;
  }
}
