/**
 * The two guarantees that make `<C>.doc.ts` safe to author.
 *
 * The schema has to be enforced, or a malformed doc file reaches the CLI as
 * plausible-looking output. And the files have to stay out of the package, or
 * build-time guidance becomes public API nobody meant to ship.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { describe as suite, test } from "vitest";

const GRID_DOC = "src/Grid/Grid.doc.ts";

suite("doc schema", () => {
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
  }, 120_000);
});

suite("doc files are build-time only", () => {
  test("they never reach consumers", () => {
    const listing = execFileSync("npm", ["pack", "--dry-run"], {
      encoding: "utf8",
      stdio: ["pipe", "pipe", "pipe"],
    });
    assert.ok(!/\.doc\./.test(listing), "a .doc file is being published");
  });

  test("the schema is not part of the public API", () => {
    assert.ok(!fs.readFileSync("src/index.ts", "utf8").includes("types/doc"));
  });
});
