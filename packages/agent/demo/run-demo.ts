/* eslint-disable no-console -- a script that reports what it does */
/**
 * Drives the demo the way a browser's agent would, through WebMCP only:
 * ui_snapshot, then ui_act to search and select, then ui_act on the
 * confirm-gated "Deactivate", where the person approves in the dialog.
 *
 * Run from the repo root: `node packages/agent/demo/run-demo.ts [output dir]`
 * Writes screenshots, the first snapshot and a transcript to the output dir,
 * by default `<system temp>/hv-agent-demo`, outside the repo.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { format } from "prettier";
import { createServer } from "vite";

const demoDir = import.meta.dirname;
const shots = resolve(process.argv[2] ?? resolve(tmpdir(), "hv-agent-demo"));
mkdirSync(shots, { recursive: true });

const server = await createServer({
  configFile: resolve(demoDir, "vite.config.ts"),
  server: { port: 5199, strictPort: false },
  logLevel: "warn",
});
await server.listen();
const url = server.resolvedUrls?.local[0] ?? "http://localhost:5199/";

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const transcript: { tool: string; input: unknown; result: unknown }[] = [];

const call = async (tool: string, input: unknown = {}) => {
  const result = await page.evaluate(
    ([name, args]) => window.webmcpHost!.callTool(name as string, args),
    [tool, input] as const,
  );
  transcript.push({ tool, input, result });
  console.log(
    `${tool} ${JSON.stringify(input)}\n  -> ${JSON.stringify(result).slice(0, 300)}`,
  );
  return result as any;
};

const writeJson = async (name: string, value: unknown) =>
  writeFileSync(
    resolve(shots, name),
    await format(JSON.stringify(value), { parser: "json" }),
  );

const shot = (name: string) =>
  page.screenshot({ path: resolve(shots, `${name}.png`), fullPage: true });

try {
  await page.goto(url);
  await page.getByRole("table").waitFor();
  await page.waitForFunction(() => window.webmcpHost?.listTools().length === 3);
  const tools = await page.evaluate(() => window.webmcpHost!.listTools());
  console.log("tools:", tools.map((tool) => tool.name).join(", "));
  await shot("01-screen");

  // 1. Read the screen.
  const snapshot = await call("ui_snapshot");
  await writeJson("snapshot.json", snapshot);

  // 2. Filter by role, search through the search field (as typing would), select two rows.
  await call("ui_act", {
    id: "role-filter",
    action: "setValue",
    input: { value: "Editor" },
  });
  await call("ui_act", {
    id: "user-search",
    action: "setValue",
    input: { value: "a" },
  });
  const table = await call("ui_query", { role: "table" });
  const rows = table.nodes[0].state.visibleRows
    .slice(0, 2)
    .map((row: any) => row.label);
  await call("ui_act", {
    id: "users-table",
    action: "selectRows",
    input: { rows },
  });
  await shot("02-search-and-select");

  // 3. Something the app refuses (allow), something unknown, a label in place of an id, something invalid.
  await call("ui_act", {
    id: "users-table",
    action: "setFilter",
    input: { column: "role", value: "Admin" },
  });
  await call("ui_act", { id: "users-screen", action: "delete" });
  await call("ui_act", { id: "Users", action: "clearSelection" });
  await call("ui_act", {
    id: "users-table",
    action: "setPage",
    input: { page: 99 },
  });

  // 4. Deactivate: confirm-gated by data-agent-confirm. The call waits for the person.
  const dialog = page.getByRole("alertdialog");
  const pressDeactivate = async (
    answer: "Cancel" | "approve",
    name?: string,
  ) => {
    await page.evaluate(() => {
      (window as any).pendingDeactivate = window.webmcpHost!.callTool(
        "ui_act",
        {
          id: "deactivate",
          action: "press",
        },
      );
    });
    await dialog.waitFor();
    await page.waitForTimeout(400); // let the dialog finish opening
    if (name) await shot(name);
    await dialog
      .getByRole(
        "button",
        answer === "Cancel" ? { name: "Cancel" } : { name: /^Deactivate/ },
      )
      .click();
    const result = await page.evaluate(() => (window as any).pendingDeactivate);
    transcript.push({
      tool: "ui_act",
      input: { id: "deactivate", action: "press" },
      result,
    });
    console.log(`ui_act deactivate (${answer}) -> ${JSON.stringify(result)}`);
    await dialog.waitFor({ state: "hidden" });
  };

  // The person says no first, then yes.
  await pressDeactivate("Cancel", "03-confirm-dialog");
  await pressDeactivate("approve");

  // 5. Read back the result.
  await call("ui_query", { id: "users-table" });
  await shot("04-after-deactivate");

  await writeJson("transcript.json", transcript);
  console.log(`Wrote the shots, snapshot.json and transcript.json to ${shots}`);
} finally {
  await browser.close();
  await server.close();
}
