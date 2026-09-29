/**
 * The UI Kit's own rendered-page rules, as one self-contained browser function.
 *
 * Two callers need these and must not disagree about them: `render-check.ts`
 * ships the function into a Playwright page, and the review viewer calls it
 * directly on an arm panel it has already mounted. The existing precedent in
 * this app is the scorer — run once in Node and handed to the browser, so that
 * "a second scorer written for the browser could disagree with the first, and
 * then neither could be trusted". This is the same rule for the same reason.
 *
 * That is why this is one exported function with no imports and no closure over
 * anything: `page.evaluate` serialises it by source, so anything it reaches for
 * from the surrounding module would be undefined by the time it runs.
 *
 * Accessibility is deliberately absent — that is `axe-core`'s, and both callers
 * run it separately. What is here is only what no accessibility tool covers.
 */

export interface RenderFinding {
  rule: string;
  detail: string;
  /** A selector or text snippet identifying the element, for a human. */
  where: string;
}

/**
 * @param scope A selector to limit every rule to, or undefined for the page.
 */
export function uikitRules(scope?: string): RenderFinding[] {
  const root =
    (scope ? document.querySelector(scope) : document.body) ?? document.body;
  const findings: RenderFinding[] = [];

  // 1. A design-token name the browser refuses. `tsc` accepts
  //    `bgcolor="atmo1"` because `HvColorAny` widens to csstype's
  //    `Property.Color`, which is `string`; `getColor` finds no such token and
  //    passes the name through; the browser drops the declaration. Every static
  //    layer is silent — `validate` reads class names, not prop values — and the
  //    element renders transparent. This app shipped exactly that bug.
  const tokens = new Set<string>();
  for (const el of [root, ...root.querySelectorAll("*")]) {
    const s = getComputedStyle(el);
    for (const name of s) {
      if (!name.startsWith("--")) continue;
      const value = s.getPropertyValue(name).trim();
      // Name and shape both have to agree, because either alone is wrong. By
      // name only: `--uikit-colors-shadow` holds a five-part box-shadow and is
      // correct. By shape only: `--uikit-breakpoints-unit: px` is a bare word
      // and also correct. What is being looked for is a property that promises
      // a colour and holds a single bare word instead of one — which is what a
      // token name that does not exist looks like.
      if (!/colou?r$/i.test(name)) continue;
      if (!/^[a-zA-Z][\w-]*$/.test(value)) continue;
      if (CSS.supports("color", value)) continue;
      // Custom properties inherit, so one bad value reaches every descendant.
      // Report the value, not each element that inherited it.
      tokens.add(`${name}: ${value}`);
    }
  }
  for (const detail of tokens)
    findings.push({
      rule: "dead-token",
      detail: `${detail} — not a colour the browser accepts`,
      where: "custom property",
    });

  // 2. Elements that take space but paint nothing — the signature of a class
  //    that resolved to no CSS. `validate` catches a class name it does not
  //    recognise; this catches the case where the name is real and the rule
  //    still produced nothing.
  for (const el of root.querySelectorAll("[class]")) {
    const cls = el.getAttribute("class") ?? "";
    if (!/\b(bg|border)-/.test(cls)) continue;
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    // Every side, not just the top: `border-b-1` paints a bottom border and an
    // only-top check reported three correct headers in this app as dead.
    const paintsBorder = [
      s.borderTopWidth,
      s.borderRightWidth,
      s.borderBottomWidth,
      s.borderLeftWidth,
    ].some((w) => Number.parseFloat(w) > 0);
    // A gradient paints through background-image while background-color stays
    // transparent, so colour alone would call it dead.
    const paintsBg =
      !/rgba\(0, 0, 0, 0\)/.test(s.backgroundColor) ||
      s.backgroundImage !== "none";
    if (/\bbg-/.test(cls) && !paintsBg)
      findings.push({
        rule: "no-effect",
        detail: `${cls.slice(0, 50)} — bg- class paints no background`,
        where: "element",
      });
    else if (/\bborder-\w/.test(cls) && !paintsBorder)
      findings.push({
        rule: "no-effect",
        detail: `${cls.slice(0, 50)} — border- class paints no border`,
        where: "element",
      });
  }

  // 3. Controls a keyboard cannot reach. axe ships no stable rule for this —
  //    `focus-order-semantics` is experimental and off by default — and an
  //    `onClick` on a `div` type-checks, lints, renders correctly, and is
  //    unusable without a mouse.
  for (const el of root.querySelectorAll(
    '[role="button"], [role="tab"], [role="link"]',
  )) {
    const ti = el.getAttribute("tabindex");
    if (ti !== null && Number.parseInt(ti, 10) >= 0) continue;
    findings.push({
      rule: "unreachable",
      detail: "interactive but not focusable by keyboard",
      where: el.textContent?.trim().slice(0, 40) || el.tagName,
    });
  }

  // 4. Content wider than the viewport. Skipped under a scope: horizontal
  //    overflow is a property of the page, and a subtree wider than the
  //    viewport may be correctly scrollable.
  if (!scope) {
    const d = document.documentElement;
    if (d.scrollWidth > d.clientWidth)
      findings.push({
        rule: "overflow",
        detail: `page scrolls horizontally: ${d.scrollWidth}px into ${d.clientWidth}px`,
        where: "document",
      });
  }

  return findings;
}
