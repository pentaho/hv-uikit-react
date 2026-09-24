/**
 * The instrument that produces the HVUIKIT-7482 numbers.
 *
 * A false positive here inflates every arm, and a category that never fires
 * makes a whole way of being off-system invisible. The fixtures are the
 * instrument's own calibration: one file that must score zero, and one that
 * must trip every category.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import { describe as suite, test } from "vitest";

import { score, scoreFile } from "./score.ts";

suite("off-system scorer", () => {
  const FIXTURES = "baseline/fixtures";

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
