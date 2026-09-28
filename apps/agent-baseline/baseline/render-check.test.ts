/**
 * Calibration for the rendered-page checks.
 *
 * `dead-token` took three attempts to get right, and each wrong version was
 * wrong in a way the app itself exposed: filtering on the property name flagged
 * `--uikit-colors-shadow`, filtering on the value shape flagged
 * `--uikit-breakpoints-unit: px`. Both are correct CSS. A check that cries wolf
 * on a library's own theme is worse than no check, so the shapes that must not
 * fire are fixtures here alongside the one that must.
 *
 * These run against a real browser with inline content rather than the app,
 * so they stay deterministic and need no dev server.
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

const check = async (body: string) => {
  const page = await browser.newPage();
  await page.setContent(`<body style="background:#fff">${body}</body>`);
  const findings = await renderCheck(page);
  await page.close();
  return findings;
};

suite("rendered-page checks", () => {
  test("a token name the browser refuses is reported", async () => {
    const findings = await check(
      `<div style="--bg-color: atmo1; background: var(--bg-color)">x</div>`,
    );
    const dead = findings.filter((f) => f.rule === "dead-token");
    assert.equal(dead.length, 1, JSON.stringify(findings));
    assert.match(dead[0].detail, /atmo1/);
  });

  test("a real token is not reported", async () => {
    const findings = await check(
      `<div style="--bg-color: #1775E0; background: var(--bg-color)">x</div>`,
    );
    assert.deepEqual(
      findings.filter((f) => f.rule === "dead-token"),
      [],
    );
  });

  test("correct CSS that only looks suspicious is left alone", async () => {
    // A colour-ish name holding a multi-part value, and a bare word under a
    // name that promises no colour. Both are what the UI Kit's own theme emits.
    const findings = await check(
      `<div style="--uikit-colors-shadow: 0 1px 1px 0 rgba(0,0,0,.1); --uikit-breakpoints-unit: px">x</div>`,
    );
    assert.deepEqual(
      findings.filter((f) => f.rule === "dead-token"),
      [],
    );
  });

  test("unreadable text is reported, readable text is not", async () => {
    const faint = await check(
      `<div style="background:#fff;color:#bbb;font-size:14px">faint</div>`,
    );
    assert.equal(faint.filter((f) => f.rule === "contrast").length, 1);

    const solid = await check(
      `<div style="background:#fff;color:#222;font-size:14px">solid</div>`,
    );
    assert.deepEqual(
      solid.filter((f) => f.rule === "contrast"),
      [],
    );
  });

  test("a control a keyboard cannot reach is reported", async () => {
    const findings = await check(
      `<div role="button" style="background:#fff;color:#222">Save</div>`,
    );
    assert.equal(findings.filter((f) => f.rule === "unreachable").length, 1);
  });
});
