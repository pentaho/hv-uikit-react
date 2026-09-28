/**
 * What only a rendered page can tell you.
 *
 * The static checks each cover a layer: `tsc` rejects wrong props, `validate`
 * rejects class names that generate no CSS, the scorer counts off-system
 * patterns. All three read source, and all three are blind to what the browser
 * actually produced.
 *
 * This session produced the evidence for that. 28 utility classes reached the
 * DOM and generated nothing — every static check passed, and the computed
 * background was `rgba(0, 0, 0, 0)`. A table row that was selected looked
 * identical to one that was not: `rgb(241,245,249)` against `rgb(248,250,252)`.
 * A picker nothing could reach with a keyboard. None of that is visible in the
 * source; all of it is one `getComputedStyle` away.
 *
 * So the rendered page is an instrument, not a screenshot for a human to squint
 * at. These checks are deterministic, and they are chosen because no earlier
 * layer can perform them.
 */
import { pathToFileURL } from "node:url";
import type { Page } from "playwright";

export interface RenderFinding {
  rule: string;
  detail: string;
  /** A selector or text snippet identifying the element, for a human. */
  where: string;
}

/** Relative luminance, per WCAG 2.x. */
function luminance([r, g, b]: number[]): number {
  const f = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

const parseRgb = (value: string): number[] | null => {
  const m = /rgba?\(([^)]+)\)/.exec(value);
  if (!m) return null;
  const parts = m[1].split(",").map((n) => Number.parseFloat(n));
  // A fully transparent colour is not a colour; treat it as absent.
  if (parts.length > 3 && parts[3] === 0) return null;
  return parts.slice(0, 3);
};

const contrast = (a: number[], b: number[]) => {
  const [l1, l2] = [luminance(a), luminance(b)].toSorted((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
};

/**
 * Run every check against a loaded page.
 *
 * Each rule answers a question no static layer can: not "is this class real"
 * but "did it do anything", not "is there an aria-label" but "can a keyboard
 * get here".
 */
export async function renderCheck(page: Page): Promise<RenderFinding[]> {
  const findings: RenderFinding[] = [];

  // 1. Text a sighted user cannot comfortably read. Only the browser knows the
  //    colour that actually won the cascade.
  const contrastIssues = await page.evaluate(() => {
    const out: { text: string; fg: string; bg: string; size: number }[] = [];
    const walk = (el: Element) => {
      const text = [...el.childNodes]
        .filter((n) => n.nodeType === 3)
        .map((n) => n.textContent?.trim())
        .filter(Boolean)
        .join(" ");
      if (text) {
        const s = getComputedStyle(el);
        // Find the nearest ancestor that actually paints a background.
        let bg = "rgba(0, 0, 0, 0)";
        let p: Element | null = el;
        while (p) {
          const c = getComputedStyle(p).backgroundColor;
          if (c && !/rgba\(0, 0, 0, 0\)|transparent/.test(c)) {
            bg = c;
            break;
          }
          p = p.parentElement;
        }
        out.push({
          text: text.slice(0, 40),
          fg: s.color,
          bg,
          size: Number.parseFloat(s.fontSize),
        });
      }
      for (const child of el.children) walk(child);
    };
    walk(document.body);
    return out;
  });

  for (const t of contrastIssues) {
    const fg = parseRgb(t.fg);
    const bg = parseRgb(t.bg);
    if (!fg || !bg) continue;
    const ratio = contrast(fg, bg);
    // WCAG AA: 3:1 for large text, 4.5:1 otherwise.
    const required = t.size >= 24 ? 3 : 4.5;
    if (ratio < required)
      findings.push({
        rule: "contrast",
        detail: `${ratio.toFixed(2)}:1 against ${required}:1 required`,
        where: t.text,
      });
  }

  // 2. Content wider than the viewport. A layout that overflows horizontally is
  //    broken in a way no source read reveals.
  const overflow = await page.evaluate(() => {
    const d = document.documentElement;
    return d.scrollWidth > d.clientWidth
      ? { scroll: d.scrollWidth, client: d.clientWidth }
      : null;
  });
  if (overflow)
    findings.push({
      rule: "overflow",
      detail: `page scrolls horizontally: ${overflow.scroll}px into ${overflow.client}px`,
      where: "document",
    });

  // 3. Controls a keyboard cannot reach. An onClick on a div type-checks, passes
  //    lint, renders correctly, and is unusable without a mouse.
  const unreachable = await page.evaluate(() => {
    const interactive = [
      ...document.querySelectorAll(
        '[role="button"], [role="tab"], [role="link"], [onclick]',
      ),
    ];
    return interactive
      .filter((el) => {
        const tag = el.tagName.toLowerCase();
        if (["button", "a", "input", "select", "textarea"].includes(tag))
          return false;
        const ti = el.getAttribute("tabindex");
        return ti === null || Number.parseInt(ti, 10) < 0;
      })
      .map((el) => el.textContent?.trim().slice(0, 40) ?? el.tagName);
  });
  for (const where of unreachable)
    findings.push({
      rule: "unreachable",
      detail: "interactive but not focusable by keyboard",
      where,
    });

  // 4. Elements that take space but paint nothing — the signature of a class
  //    that resolved to no CSS. `validate` catches the unknown class; this
  //    catches the case where the class is real and still did nothing.
  const invisible = await page.evaluate(() => {
    const out: string[] = [];
    for (const el of document.querySelectorAll("[class]")) {
      const cls = el.getAttribute("class") ?? "";
      if (!/\b(bg|border|text)-/.test(cls)) continue;
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const paintsBg = !/rgba\(0, 0, 0, 0\)/.test(s.backgroundColor);
      const paintsBorder = Number.parseFloat(s.borderTopWidth) > 0;
      if (/\bbg-/.test(cls) && !paintsBg)
        out.push(`${cls.slice(0, 50)} — bg- class paints no background`);
      else if (/\bborder-\w/.test(cls) && !paintsBorder)
        out.push(`${cls.slice(0, 50)} — border- class paints no border`);
    }
    return out;
  });
  for (const detail of invisible)
    findings.push({ rule: "no-effect", detail, where: "element" });

  // 5. A design-token name the browser refuses. `tsc` accepts
  //    `bgcolor="atmo1"` because `HvColorAny` widens to csstype's
  //    `Property.Color`, which is `string`; `getColor` finds no such token and
  //    passes the name through; the browser drops the declaration. Every static
  //    layer is silent — `validate` reads class names, not prop values — and the
  //    element renders transparent. This app shipped exactly that bug.
  const badTokens = await page.evaluate(() => {
    const seen = new Map<string, string>();
    for (const el of document.querySelectorAll("*")) {
      const s = getComputedStyle(el);
      for (const name of s) {
        if (!name.startsWith("--")) continue;
        const value = s.getPropertyValue(name).trim();
        // Name and shape both have to agree, because either alone is wrong.
        // By name only: `--uikit-colors-shadow` holds a five-part box-shadow
        // and is correct. By shape only: `--uikit-breakpoints-unit: px` is a
        // bare word and also correct. What is being looked for is a property
        // that promises a colour and holds a single bare word instead of one —
        // which is what a token name that does not exist looks like.
        if (!/colou?r$/i.test(name)) continue;
        if (!/^[a-zA-Z][\w-]*$/.test(value)) continue;
        if (CSS.supports("color", value)) continue;
        // Custom properties inherit, so one bad value reaches every
        // descendant. Report the value, not each element that inherited it.
        if (!seen.has(`${name}:${value}`))
          seen.set(
            `${name}:${value}`,
            `${name}: ${value} — not a colour the browser accepts`,
          );
      }
    }
    return [...seen.values()];
  });
  for (const detail of badTokens)
    findings.push({ rule: "dead-token", detail, where: "custom property" });

  return findings;
}

const isEntrypoint =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint) {
  const [url, width = "1440", height = "900"] = process.argv.slice(2);
  if (!url) {
    console.error("usage: render-check.ts <url> [width] [height]");
    process.exitCode = 1;
  } else {
    // Imported here rather than at the top: the module is a library first, and
    // importing a browser driver to read its types would be a strange cost.
    const { chromium } = await import("playwright");
    const browser = await chromium.launch();
    const page = await browser.newPage({
      viewport: { width: Number(width), height: Number(height) },
    });
    await page.goto(url, { waitUntil: "networkidle" });
    const findings = await renderCheck(page);
    await browser.close();

    for (const f of findings)
      console.info(`  ${f.rule.padEnd(12)} ${f.detail}  ${f.where}`);
    const byRule: Record<string, number> = {};
    for (const f of findings) byRule[f.rule] = (byRule[f.rule] ?? 0) + 1;
    console.info(`\n  ${findings.length} rendered-page findings`);
    for (const [rule, n] of Object.entries(byRule).toSorted())
      console.info(`    ${rule.padEnd(12)} ${n}`);
    if (findings.length) process.exitCode = 1;
  }
}
