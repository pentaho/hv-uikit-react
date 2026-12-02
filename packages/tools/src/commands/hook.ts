import { existsSync, globSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";

import { lint } from "../core/lint.js";

/** Whether `dir` holds code oxlint would read (none yet in a new project's empty `src`). */
const hasCode = (dir: string) =>
  globSync("**/*.{js,jsx,ts,tsx,mjs,cjs,mts,cts}", {
    cwd: dir,
    exclude: (name) => path.basename(name) === "node_modules",
  }).length > 0;

/** What a stop hook receives on stdin: Claude Code, Codex and Copilot (VS Code's format, or the CLI's camelCase one). */
interface StopInput {
  stop_hook_active?: boolean;
  cwd?: string;
}

/**
 * The design problems in the project's code (its `src`, else the whole project) as `uikit-tools lint` reports them,
 * when an agent's stop input arrives ("" when clean); undefined when nothing was linted: this stop already follows
 * the hook's own report (so the agent is never held in a loop), or there's no code yet. Throws when the linter fails.
 */
export function hookProblems(
  input: string,
  project: string,
): string | undefined {
  try {
    if ((JSON.parse(input) as StopInput).stop_hook_active) return undefined;
  } catch {
    return undefined;
  }
  const root = realpathSync(project);
  const target = existsSync(path.join(root, "src")) ? "src" : ".";
  if (!hasCode(path.join(root, target))) return undefined;
  const { report, ok } = lint([target], root);
  return ok ? "" : report;
}

/** The project the agent works in: Claude Code names it in the environment; Codex and Copilot send their cwd. */
function projectOf(input: string) {
  if (process.env.CLAUDE_PROJECT_DIR) return process.env.CLAUDE_PROJECT_DIR;
  try {
    return (JSON.parse(input) as StopInput).cwd ?? process.cwd();
  } catch {
    return process.cwd();
  }
}

/**
 * `uikit-tools hook`: the stop hook `init` adds for Claude Code, Codex and GitHub Copilot. When the agent is about to
 * finish with code that breaks a design rule, whichever way it wrote the files, the problems go back to it to fix
 * first, as the JSON all three read (`decision: "block"`, the `reason` becoming the agent's next prompt). When the
 * linter can't run, the agent isn't held up (exit 1, shown to the person).
 */
export function hook() {
  try {
    const input = readFileSync(0, "utf8");
    const problems = hookProblems(input, projectOf(input));
    process.stdout.write(
      `${JSON.stringify(
        problems
          ? {
              decision: "block",
              reason: `${problems}\nFix these UI Kit design problems before finishing; \`npx --no-install uikit-tools rule uikit/<name>\` explains a finding's rule, \`uikit-tools info <Component>\` a component.`,
            }
          : {},
      )}\n`,
    );
  } catch (error) {
    process.stderr.write(
      `The UI Kit design rules weren't checked: ${(error as Error).message}\n`,
    );
    process.exitCode = 1;
  }
}
