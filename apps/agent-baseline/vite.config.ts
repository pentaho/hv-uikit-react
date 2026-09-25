import fs from "node:fs";
import path from "node:path";
import react from "@vitejs/plugin-react";
import unoCSS from "unocss/vite";
import { defineConfig, type Plugin } from "vite";

import { score } from "./baseline/score.ts";

const RUNS = path.resolve(import.meta.dirname, "baseline/runs");
const VIRTUAL = "virtual:baseline-scores";

/**
 * Score every recorded run in Node and hand the result to the browser.
 *
 * The viewer shows the same numbers `npm run spike:score` prints because it runs
 * the same function — not a reimplementation of it. A second scorer written for
 * the browser could disagree with the first, and then neither could be trusted.
 */
function baselineScores(): Plugin {
  const collect = async () => {
    const out: Record<
      string,
      { findings: unknown[]; compiler: { errors: number; first?: string } }
    > = {};
    if (!fs.existsSync(RUNS)) return out;
    // Every recorded run gets an entry, so a clean one reads as "0 findings"
    // rather than as an arm nobody recorded.
    for (const arm of fs.readdirSync(RUNS)) {
      const dir = path.join(RUNS, arm);
      if (!fs.statSync(dir).isDirectory()) continue;
      for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".tsx")))
        out[`${arm}/${file}`] = { findings: [], compiler: { errors: 0 } };
    }
    const { findings, compiler } = await score([RUNS]);
    const key = (file: string) =>
      path.relative(RUNS, file).split(path.sep).join("/");
    for (const f of findings) out[key(f.file)]?.findings.push(f);
    for (const [file, report] of Object.entries(compiler)) {
      const entry = out[key(file)];
      if (entry) entry.compiler = report;
    }
    return out;
  };

  return {
    name: "baseline-scores",
    resolveId: (id) => (id === VIRTUAL ? `\0${VIRTUAL}` : undefined),
    async load(id) {
      if (id !== `\0${VIRTUAL}`) return undefined;
      return `export default ${JSON.stringify(await collect())}`;
    },
    configureServer(server) {
      // Re-score when a run changes, so the viewer never shows a stale number.
      server.watcher.add(RUNS);
      server.watcher.on("all", (_e, file) => {
        if (!file.startsWith(RUNS)) return;
        const mod = server.moduleGraph.getModuleById(`\0${VIRTUAL}`);
        if (mod) server.moduleGraph.invalidateModule(mod);
        server.ws.send({ type: "full-reload" });
      });
    },
  };
}

export default defineConfig({
  resolve: {
    // No `@uikit/source` condition, deliberately. The other apps here resolve
    // the UI Kit to `packages/*/src`; a product team installs the tarball, which
    // carries `dist` and nothing else — no stories, no `<C>.doc.ts`, no source
    // to read. Resolving the same way a consumer does is what makes an arm
    // recorded here mean anything about a consumer, and it is what leaves
    // `describe` something to add: the published types already carry prop types
    // and their JSDoc.
    //
    // The packages must be built first: `npm run build`.
    alias: [
      // Arm 1 writes `@hitachivantara/*` from v6 training data. Aliasing makes
      // that resolve to the v7 package so the output fails where it actually
      // fails — on `HvTextField`, which v7 removed — rather than on a missing
      // package, which would hide the interesting error behind a boring one.
      //
      // Both v7 packages are dependencies for this reason, not because the app
      // imports them directly: they are what the aliases resolve to.
      {
        find: /^@hitachivantara\/uikit-react-(.*)$/,
        replacement: "@pentaho/uikit-react-$1",
      },
      {
        find: /^@hitachivantara\/uikit-styles$/,
        replacement: "@pentaho/uikit-styles",
      },
    ],
  },
  plugins: [unoCSS(), react(), baselineScores()],
  test: {
    environment: "node",
    include: ["baseline/**/*.test.ts"],
    testTimeout: 30_000,
  },
});
