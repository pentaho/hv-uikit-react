/**
 * Build the component description index this CLI serves.
 *
 * Extraction needs the TypeScript sources, which the published package does not
 * ship. So descriptions are generated here at build time and served at runtime.
 */
import fs from "node:fs";
import path from "node:path";

import { describe } from "./describe.ts";
import { render } from "./render.ts";

const CORE = path.resolve(import.meta.dirname, "../../core/src");
const OUT = path.resolve(import.meta.dirname, "../src/descriptions");

const components = fs
  .readdirSync(CORE)
  .filter((d) => fs.existsSync(path.join(CORE, d, `${d}.tsx`)))
  .toSorted();

fs.mkdirSync(OUT, { recursive: true });

const index = [];
/**
 * The machine-readable half of the contract: every prop whose legal values the
 * type system already knows, keyed by component. Validation reads this instead
 * of a hand-maintained list, so a rule cannot silently disagree with the type it
 * is checking against.
 */
const enums: Record<string, Record<string, string[]>> = {};
let ok = 0;
let failed = 0;

for (const c of components) {
  try {
    const d = await describe(c);
    const { md } = await render(c);
    const { md: dense } = await render(c, { dense: true });
    fs.writeFileSync(path.join(OUT, `${d.name}.md`), md);
    fs.writeFileSync(path.join(OUT, `${d.name}.dense.md`), dense);
    index.push({
      name: d.name,
      file: `${d.name}.md`,
      props: d.props.length,
      hasGuidance: Boolean(d.guidance),
      bytes: md.length,
      denseBytes: dense.length,
    });
    const propEnums = Object.fromEntries(
      d.props
        .filter((p) => p.values?.length)
        .map((p) => [p.name, p.values as string[]]),
    );
    if (Object.keys(propEnums).length) enums[d.name] = propEnums;
    ok++;
  } catch {
    failed++;
  }
}

fs.writeFileSync(path.join(OUT, "index.json"), JSON.stringify(index, null, 2));
fs.writeFileSync(path.join(OUT, "enums.json"), JSON.stringify(enums));

const total = index.reduce((n, e) => n + e.bytes, 0);
const denseTotal = index.reduce((n, e) => n + e.denseBytes, 0);
const guided = index.filter((e) => e.hasGuidance).length;
const enumProps = Object.values(enums).reduce(
  (n, e) => n + Object.keys(e).length,
  0,
);
console.info(`  components: ${ok} ok, ${failed} failed`);
console.info(
  `  derived enums: ${enumProps} props across ${Object.keys(enums).length} components`,
);
console.info(`  with authored guidance: ${guided}/${ok}`);
console.info(
  `  index size: ${(total / 1024).toFixed(0)}KB total, ${Math.round(total / ok)}b avg`,
);
console.info(
  `  ~tokens all-full: ${Math.round(total / 4 / 1000)}k, all-dense: ${Math.round(denseTotal / 4 / 1000)}k (${Math.round(100 - (denseTotal * 100) / total)}% smaller, usable context ~120k)`,
);
