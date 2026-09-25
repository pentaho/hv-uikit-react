/**
 * What the compiler already says about an arm.
 *
 * Every finding the recorded baseline produced is one `tsc` reports too: the v6
 * import scope in all three files, and the removed `xs`/`sm`/`md` props on
 * `HvGrid`. An agent that typechecks its work converges on those without any
 * context at all — it is told the props are wrong, though not that the
 * replacement is `size={{ xs: 12 }}`, which is what the doc file adds.
 *
 * So a finding the compiler also reports costs a round trip, and a finding it
 * is silent about costs a bug. The same number today, and not the same result.
 * Separating them is the only way to read a score as a claim about what reaches
 * a reviewer.
 *
 * Silence is the interesting half. `sx` on `HvGrid`, an icon button with no
 * accessible name, a literal hex, a class that generates no CSS: all compile
 * with zero errors.
 */
import path from "node:path";
import ts from "typescript";

const REPO = path.resolve(import.meta.dirname, "../../..");

/**
 * The same aliases the viewer uses, pointed at the published types.
 *
 *
 * Without them an arm that reached for the v6 scope reports one "cannot find
 * module" and nothing else — the package name, not the mistakes inside. With
 * them the compiler gets far enough to say `HvTextField` is not exported and
 * that `xs`/`sm`/`md` are not assignable, which is what the arm actually did.
 *
 * They point at `dist`, not `src`, because that is what a consumer installs and
 * therefore what a consumer's own typecheck would say.
 */
const V6_ALIASES: Record<string, string[]> = {
  "@hitachivantara/uikit-react-core": ["packages/core/dist/index.d.ts"],
  "@hitachivantara/uikit-react-icons": ["packages/icons/dist/index.d.ts"],
  "@hitachivantara/uikit-styles": ["packages/styles/dist/index.d.ts"],
};

export interface CompilerReport {
  errors: number;
  /** The first message, for a cell that has room for one line. */
  first?: string;
}

/**
 * Typecheck every arm at once.
 *
 * One program for all of them, because creating a program is most of the cost
 * and the files share every import they have.
 */
export function typecheckAll(files: string[]): Record<string, CompilerReport> {
  const out: Record<string, CompilerReport> = {};
  if (files.length === 0) return out;

  const program = ts.createProgram(files, {
    target: ts.ScriptTarget.Latest,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    jsx: ts.JsxEmit.ReactJSX,
    noEmit: true,
    skipLibCheck: true,
    strict: true,
    baseUrl: REPO,
    paths: V6_ALIASES,
  });

  for (const file of files) {
    const source = program.getSourceFile(file);
    if (!source) continue;
    const diagnostics = [
      ...program.getSyntacticDiagnostics(source),
      ...program.getSemanticDiagnostics(source),
    ];
    out[file] = {
      errors: diagnostics.length,
      first: diagnostics[0]
        ? ts.flattenDiagnosticMessageText(diagnostics[0].messageText, " ")
        : undefined,
    };
  }
  return out;
}
