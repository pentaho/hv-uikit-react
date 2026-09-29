/**
 * Calibration for the rendered-page checks.
 *
 * Two things are being pinned here, and they are different in kind.
 *
 * The contrast cases are not testing our arithmetic — `axe-core` does that
 * arithmetic, and testing someone else's library is waste. They are here
 * because each one is a case a hand-rolled check in this file got *wrong*
 * before axe replaced it, and a future "this is only a few lines of maths"
 * should have to delete a failing test to act on that instinct.
 *
 * The UI Kit cases are the opposite: no canonical tool covers them, so the
 * calibration has to live here. `dead-token` took three attempts, and each
 * wrong version was wrong in a way the app itself exposed — filtering on the
 * property name flagged `--uikit-colors-shadow`, filtering on the value's shape
 * flagged `--uikit-breakpoints-unit: px`, and both are correct CSS. A check that
 * cries wolf on the library's own theme is worse than no check, so the shapes
 * that must not fire are fixtures alongside the one that must.
 *
 * These run against a real browser with inline content rather than the app, so
 * they stay deterministic and need no dev server.
 */
import assert from "node:assert/strict";
import { chromium, type Browser } from "playwright";
import { afterAll, beforeAll, describe as suite, test } from "vitest";

import { renderCheck } from "./render-check.ts";

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(() => browser?.close());

/** Findings of one rule, for a fragment. */
const rule = async (id: string, body: string) => {
  const page = await browser.newPage();
  await page.setContent(
    `<body style="background:#fff;color:#111">${body}</body>`,
  );
  const findings = await renderCheck(page);
  await page.close();
  return findings.filter((f) => f.rule === id);
};

suite("accessibility is axe's job", () => {
  // #8E8E8E on white is ~3.5:1 — above WCAG's 3:1 large-text bar, below the
  // 4.5:1 normal bar. Every case here turns on which bar applies.
  const GREY = "#8E8E8E";
  const text = (css: string) =>
    `<p style="background:#fff;color:${GREY};${css}">Sample text</p>`;

  test("normal 14px below the bar is reported", async () => {
    assert.equal(
      (await rule("color-contrast", text("font-size:14px"))).length,
      1,
    );
  });

  test("bold 19px is large text and passes", async () => {
    // The hand-rolled check ignored font-weight and reported this. WCAG counts
    // >=18.66px bold as large, so the bar is 3:1 and 3.5:1 clears it.
    assert.deepEqual(
      await rule("color-contrast", text("font-size:19px;font-weight:700")),
      [],
    );
  });

  test("normal 19px is not large text and fails", async () => {
    // The companion to the case above: without the weight, the 4.5:1 bar holds.
    assert.equal(
      (await rule("color-contrast", text("font-size:19px"))).length,
      1,
    );
  });

  test("a translucent foreground is composited before it is judged", async () => {
    // The hand-rolled check treated rgba(0,0,0,0.35) as opaque black and passed
    // it. Composited against white it is about 2.3:1.
    assert.equal(
      (
        await rule(
          "color-contrast",
          `<p style="background:#fff;color:rgba(0,0,0,0.35);font-size:14px">Faint</p>`,
        )
      ).length,
      1,
    );
  });

  test("text over a background image is not asserted either way", async () => {
    // The hand-rolled check called this a definite failure. The ratio genuinely
    // cannot be computed, so axe files it under `incomplete` and it is surfaced
    // as an undecided count rather than as a finding.
    const image =
      "data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==";
    assert.deepEqual(
      await rule(
        "color-contrast",
        `<p style="background:#fff url(${image});color:#eee;font-size:14px">Over image</p>`,
      ),
      [],
    );
  });

  test("an icon button with no accessible name is reported", async () => {
    // Nothing hand-rolled here ever caught this, and it is one of the defects
    // the spike set out to measure.
    assert.equal(
      (
        await rule(
          "button-name",
          `<button><svg width="16" height="16"><rect width="16" height="16"/></svg></button>`,
        )
      ).length,
      1,
    );
  });
});

suite("what axe has no rule for", () => {
  test("a token name the browser refuses is reported", async () => {
    const found = await rule(
      "dead-token",
      `<div style="--bg-color: atmo1; background: var(--bg-color)">x</div>`,
    );
    assert.equal(found.length, 1);
    assert.match(found[0].detail, /atmo1/);
  });

  test("a real token is not reported", async () => {
    assert.deepEqual(
      await rule(
        "dead-token",
        `<div style="--bg-color: #1775E0; background: var(--bg-color)">x</div>`,
      ),
      [],
    );
  });

  test("correct CSS that only looks suspicious is left alone", async () => {
    // A colour-ish name holding a multi-part value, and a bare word under a
    // name that promises no colour. Both are what the UI Kit's own theme emits.
    assert.deepEqual(
      await rule(
        "dead-token",
        `<div style="--uikit-colors-shadow: 0 1px 1px 0 rgba(0,0,0,.1); --uikit-breakpoints-unit: px">x</div>`,
      ),
      [],
    );
  });

  test("a class that paints nothing is reported", async () => {
    assert.equal(
      (
        await rule(
          "no-effect",
          `<div class="bg-atmo1" style="width:40px;height:40px">x</div>`,
        )
      ).length,
      1,
    );
  });

  test("a border on a side other than the top is not called dead", async () => {
    // The rule checked `borderTopWidth` only, so `border-b-1` — three correct
    // headers in this app — was reported as painting nothing.
    assert.deepEqual(
      await rule(
        "no-effect",
        `<div class="border-b-1" style="width:40px;height:40px;border-bottom:1px solid #111">x</div>`,
      ),
      [],
    );
  });

  test("a gradient background is not called dead", async () => {
    // A gradient paints through background-image; background-color stays
    // transparent, which the colour-only check read as nothing painted.
    assert.deepEqual(
      await rule(
        "no-effect",
        `<div class="bg-gradient" style="width:40px;height:40px;background-image:linear-gradient(#000,#fff)">x</div>`,
      ),
      [],
    );
  });

  test("a control a keyboard cannot reach is reported", async () => {
    assert.equal(
      (await rule("unreachable", `<div role="button">Save</div>`)).length,
      1,
    );
  });

  test("a page wider than its viewport is reported", async () => {
    assert.equal(
      (await rule("overflow", `<div style="width:3000px;height:10px"></div>`))
        .length,
      1,
    );
  });
});
