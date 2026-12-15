import assert from "node:assert/strict";
import { symlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  bundledNames,
  classify,
  resolveInLock,
  unauditedBundles,
  validateAccepted,
} from "./audit-published.mjs";
import { makeRepo, run } from "./test-utils.mjs";

const here = dirname(fileURLToPath(import.meta.url));

// the shape npm audit --json answers with, trimmed
const advisory = (id, severity, range) => ({
  source: 1,
  name: "react-router",
  title: `advisory ${id}`,
  url: `https://github.com/advisories/${id}`,
  severity,
  range,
});
const report = {
  vulnerabilities: {
    "react-router": {
      name: "react-router",
      severity: "high",
      via: [
        advisory("GHSA-high", "high", ">=6.0.0 <7.18.3"),
        advisory("GHSA-moderate", "moderate", ">=6.0.0 <7.18.0"),
      ],
      nodes: ["node_modules/react-router"],
    },
    // a package flagged only because it depends on a vulnerable one: no advisory of its own
    "react-router-dom": {
      name: "react-router-dom",
      severity: "high",
      via: ["react-router"],
      nodes: ["node_modules/react-router-dom"],
    },
  },
};
const today = "2026-12-14";
// a review date the command (which uses the real date) accepts
const inAMonth = new Date(Date.now() + 30 * 86_400_000)
  .toISOString()
  .slice(0, 10);
const status = (result, id) => result.findings.find((f) => f.id === id).status;
const accept = (id, until = "2027-02-28", pkg = "react-router") => ({
  id,
  package: pkg,
  reason: "why",
  until,
});

describe("classify", () => {
  it("fails a new advisory at the level, and only reports one below it", () => {
    const result = classify(report, { level: "high", today });
    assert.equal(result.failed, true);
    assert.equal(status(result, "GHSA-high"), "FAIL: new");
    assert.equal(status(result, "GHSA-moderate"), "report");
  });

  it("ignores entries that only point at another package", () => {
    const result = classify(report, { level: "high", today });
    assert.deepEqual(
      result.findings.map((f) => f.id),
      ["GHSA-high", "GHSA-moderate"],
    );
  });

  it("passes an accepted advisory until its date, that day included", () => {
    const accepted = [accept("GHSA-high")];
    const result = classify(report, { accepted, level: "high", today });
    assert.equal(result.failed, false);
    assert.equal(status(result, "GHSA-high"), "accepted until 2027-02-28");
    assert.equal(
      classify(report, { accepted, level: "high", today: "2027-02-28" }).failed,
      false,
    );
  });

  it("fails an accepted advisory after its date", () => {
    const accepted = [accept("GHSA-high", "2026-12-13")];
    const result = classify(report, { accepted, level: "high", today });
    assert.equal(result.failed, true);
    assert.match(status(result, "GHSA-high"), /expired/);
  });

  it("lists acceptances that no longer match an advisory", () => {
    const accepted = [accept("GHSA-high"), accept("GHSA-fixed")];
    assert.deepEqual(
      classify(report, { accepted, level: "high", today }).stale,
      ["GHSA-fixed (react-router)"],
    );
  });

  it("doesn't let an acceptance for one package cover another", () => {
    const accepted = [accept("GHSA-high", "2027-02-28", "other-lib")];
    const result = classify(report, { accepted, level: "high", today });
    assert.equal(result.failed, true);
    assert.equal(status(result, "GHSA-high"), "FAIL: new");
    assert.deepEqual(result.stale, ["GHSA-high (other-lib)"]);
  });

  it("keeps the same advisory through two packages as two findings", () => {
    const shared = advisory("GHSA-high", "high", ">=6.0.0 <7.18.3");
    const twice = {
      vulnerabilities: {
        "react-router": { via: [shared], nodes: [] },
        "other-lib": { via: [shared], nodes: [] },
      },
    };
    const accepted = [accept("GHSA-high")];
    const result = classify(twice, { accepted, level: "high", today });
    assert.deepEqual(
      result.findings.map((f) => `${f.name}: ${f.status}`),
      ["react-router: accepted until 2027-02-28", "other-lib: FAIL: new"],
    );
    assert.equal(result.failed, true);
  });

  it("blocks moderate too when asked", () => {
    const accepted = [accept("GHSA-high")];
    const result = classify(report, { accepted, level: "moderate", today });
    assert.equal(status(result, "GHSA-moderate"), "FAIL: new");
  });

  it("passes a clean report", () => {
    const result = classify({ vulnerabilities: {} }, { level: "high", today });
    assert.deepEqual(result, { findings: [], failed: false, stale: [] });
  });
});

describe("validateAccepted", () => {
  const file = (...advisories) => ({ advisories });

  it("accepts entries with an id, a reason and a YYYY-MM-DD date", () => {
    const entries = [accept("GHSA-high")];
    assert.deepEqual(validateAccepted(file(...entries), today), entries);
    assert.deepEqual(validateAccepted(file(), today), []);
  });

  for (const [label, until] of [
    ["missing", undefined],
    ["day first", "28/02/2026"],
    ["with a time", "2026-12-14T00:00"],
    ["unpadded", "2026-1-5"],
    ["not a real day", "2027-02-30"],
    ["not a string", 20270228],
  ]) {
    it(`rejects a review date that's ${label}`, () => {
      assert.throws(
        () =>
          validateAccepted(
            file({ id: "GHSA-a", package: "a", reason: "why", until }),
            today,
          ),
        /"until" must be a date/,
      );
    });
  }

  it("rejects an entry without a reason or an id", () => {
    assert.throws(
      () =>
        validateAccepted(
          file({ id: "GHSA-a", package: "a", reason: " ", until: today }),
          today,
        ),
      /no reason/,
    );
    assert.throws(
      () =>
        validateAccepted(
          file({ package: "a", reason: "why", until: today }),
          today,
        ),
      /no id/,
    );
  });

  it("rejects a file without a list", () => {
    assert.throws(() => validateAccepted({}, today), /must be a list/);
  });

  it("rejects an entry without the package it covers", () => {
    assert.throws(
      () =>
        validateAccepted(
          file({ id: "GHSA-a", reason: "why", until: today }),
          today,
        ),
      /no package/,
    );
  });

  it("rejects a review date more than a year ahead", () => {
    assert.throws(
      () => validateAccepted(file(accept("GHSA-a", "9999-12-31")), today),
      /more than a year ahead/,
    );
    assert.deepEqual(
      validateAccepted(file(accept("GHSA-a", "2027-12-14")), today),
      [accept("GHSA-a", "2027-12-14")],
    );
  });
});

describe("bundledNames", () => {
  it("reads the bundles from the rollup config", () => {
    const source = `export default [
  createEsmBundleConfig("react"),
  createEsmBundleConfig("react-dom", ["react"]),
  createEsmBundleConfig( "react-router-dom", ["react"]),
];`;
    assert.deepEqual(bundledNames(source), [
      "react",
      "react-dom",
      "react-router-dom",
    ]);
  });
});

// a lockfile where the plugin and a library share react, and the plugin has its own lodash
const lock = {
  "": {},
  "node_modules/react": { version: "18.3.1" },
  "node_modules/lodash": { version: "4.18.1" },
  "packages/app-shell-vite-plugin/node_modules/lodash": {
    version: "4.17.20",
    dev: true,
  },
  "packages/shared/node_modules/react-dom": { version: "18.3.1" },
  // the plugin's own copy of zod, not dev-only, while the library gets the hoisted one
  "node_modules/zod": { version: "4.6.7" },
  "packages/app-shell-vite-plugin/node_modules/zod": { version: "3.22.4" },
};
const plugin = "packages/app-shell-vite-plugin";
const libraries = [
  { dir: plugin, pkg: { peerDependencies: { react: "^18.2.0" } } },
  {
    dir: "packages/shared",
    pkg: {
      dependencies: {
        lodash: "^4.18.0",
        "react-dom": "^18.2.0",
        zod: "^4.6.7",
      },
    },
  },
];

describe("resolveInLock", () => {
  it("finds the nearest copy, as Node does", () => {
    assert.equal(
      resolveInLock(lock, plugin, "lodash"),
      `${plugin}/node_modules/lodash`,
    );
    assert.equal(
      resolveInLock(lock, "packages/shared", "lodash"),
      "node_modules/lodash",
    );
    assert.equal(resolveInLock(lock, plugin, "react"), "node_modules/react");
    assert.equal(resolveInLock(lock, plugin, "missing"), undefined);
  });
});

describe("unauditedBundles", () => {
  it("passes a bundle that's the copy a library's peer resolves to", () => {
    assert.deepEqual(unauditedBundles(lock, plugin, ["react"], libraries), []);
  });

  it("flags a bundle built from the plugin's own copy, not the libraries'", () => {
    assert.deepEqual(unauditedBundles(lock, plugin, ["lodash"], libraries), [
      "lodash",
    ]);
  });

  it("flags a bundle whose copy differs from the library's, even if it isn't dev-only", () => {
    assert.deepEqual(unauditedBundles(lock, plugin, ["zod"], libraries), [
      "zod",
    ]);
  });

  it("flags a bundle whose name no library lists", () => {
    assert.deepEqual(
      unauditedBundles(lock, plugin, ["react"], [libraries[1]]),
      ["react"],
    );
  });

  it("flags a bundle the plugin can't resolve at all", () => {
    // packages/shared gets its own react-dom; the plugin would resolve none
    assert.deepEqual(unauditedBundles(lock, plugin, ["react-dom"], libraries), [
      "react-dom",
    ]);
  });

  it("flags a bundle npm marks dev-only, which --omit dev leaves out", () => {
    const devLock = {
      ...lock,
      "node_modules/react": { version: "18.3.1", dev: true },
    };
    assert.deepEqual(unauditedBundles(devLock, plugin, ["react"], libraries), [
      "react",
    ]);
  });
});

describe("as a command", () => {
  const files = (extra = {}) => ({
    "packages/app-shell-vite-plugin/package.json": {
      name: "@pentaho/app-shell-vite-plugin",
      version: "3.1.0",
      peerDependencies: { react: "^18.2.0" },
    },
    "packages/app-shell-vite-plugin/rollup.config.js":
      'createEsmBundleConfig("react");',
    "package-lock.json": {
      packages: { "": {}, "node_modules/react": { version: "18.3.1" } },
    },
    ...extra,
  });
  const audit = (body) => ({
    audit: { stdout: JSON.stringify(body), code: 1 },
  });
  // every run must ask npm for a real, lockfile-only, non-dev audit, never an offline one
  const runAudit = (repo, options = {}) =>
    run("audit-published.mjs", repo, {
      ...options,
      env: {
        REQUIRE_ARGS:
          "audit,--package-lock-only,--omit,dev,--json,--offline=false,--audit=true",
        ...options.env,
      },
    });

  it("rejects an unknown --level", () => {
    const { code, out } = runAudit(makeRepo(files()), {
      npm: audit({ vulnerabilities: {} }),
      args: ["--level", "severe"],
    });
    assert.notEqual(code, 0, out);
    assert.match(out, /--level must be one of/);
  });

  it("runs when started through a symlink, whatever Node's symlink options", () => {
    const repo = makeRepo(files());
    const link = join(repo, "linked-audit.mjs");
    symlinkSync(join(here, "audit-published.mjs"), link);
    for (const node of [[], ["--preserve-symlinks-main"]]) {
      const { code, out } = runAudit(repo, {
        npm: audit({ vulnerabilities: {} }),
        node,
        path: link,
      });
      assert.equal(code, 0, out);
      assert.match(out, /No advisories reach apps/, `node ${node.join(" ")}`);
    }
  });

  it("fails on a new high advisory", () => {
    const { code, out } = runAudit(makeRepo(files()), {
      npm: audit(report),
    });
    assert.equal(code, 1, out);
    assert.match(out, /FAIL: new/);
  });

  it("passes when the high advisory is accepted", () => {
    const repo = makeRepo(
      files({
        ".github/security/accepted-advisories.json": {
          advisories: [accept("GHSA-high", inAMonth)],
        },
      }),
    );
    const { code, out } = runAudit(repo, {
      npm: audit(report),
    });
    assert.equal(code, 0, out);
    assert.match(out, new RegExp(`accepted until ${inAMonth}`));
  });

  it("fails on an acceptance without a valid date", () => {
    const repo = makeRepo(
      files({
        ".github/security/accepted-advisories.json": {
          advisories: [{ id: "GHSA-high", reason: "why" }],
        },
      }),
    );
    const { code, out } = runAudit(repo, {
      npm: audit(report),
    });
    assert.notEqual(code, 0, out);
    assert.match(out, /"until" must be a date/);
  });

  it("fails when npm answers with an error instead of a report", () => {
    const { code, out } = runAudit(makeRepo(files()), {
      // the shape npm 11 prints for a registry error
      npm: audit({
        message: "request to https://registry.npmjs.org failed",
        method: "POST",
        uri: "https://registry.npmjs.org/-/npm/v1/security/advisories/bulk",
        statusCode: 503,
        body: "",
      }),
    });
    assert.notEqual(code, 0, out);
    assert.match(out, /npm audit gave no report/);
  });

  it("fails when the plugin bundles a copy no library depends on", () => {
    const repo = makeRepo(
      files({
        "packages/app-shell-vite-plugin/rollup.config.js":
          'createEsmBundleConfig("react"); createEsmBundleConfig("lodash");',
      }),
    );
    const { code, out } = runAudit(repo, {
      npm: audit({ vulnerabilities: {} }),
    });
    assert.notEqual(code, 0, out);
    assert.match(out, /bundles lodash from a copy no library depends on/);
  });

  it("audits every library under packages/, private ones included", () => {
    const repo = makeRepo(
      files({
        "packages/icons/package.json": {
          name: "@pentaho/uikit-react-icons",
          private: true,
        },
      }),
    );
    // the fake npm only answers an audit that names exactly these workspaces
    const { code, out } = runAudit(repo, {
      npm: audit({ vulnerabilities: {} }),
      env: {
        EXPECT_WORKSPACES: "packages/app-shell-vite-plugin,packages/icons",
      },
    });
    assert.equal(code, 0, out);
    assert.match(out, /No advisories reach apps/);
  });
});
