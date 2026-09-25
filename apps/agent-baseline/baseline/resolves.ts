/**
 * Does the output resolve at all?
 *
 * Style is only worth measuring on code that runs. Arm 1 of the form panel
 * imports `HvTextField`, which v7 removed: it scores one finding — fewer than
 * the arm that renders with its columns wrong — because whether the code works
 * is not one of the things the scorer counts. Ranking a broken output above a
 * working one is not a weighting problem, it is a category error.
 *
 * So this is a gate, not another category: an arm either resolves or it does
 * not, and only the ones that do have style worth scoring. Reported beside the
 * score rather than folded into it, so the recorded totals still mean what they
 * meant when they were recorded.
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const CORE = path.resolve(
  import.meta.dirname,
  "../../../packages/core/src/index.ts",
);

/** UI Kit imports, whichever scope the arm reached for. */
const UIKIT = /^@(?:pentaho|hitachivantara)\/uikit-react-core$/;

let cached: Set<string> | undefined;

/**
 * Every name the package exports, resolved the way `tsc` resolves it.
 *
 * Reading `index.ts` directly would miss everything re-exported by wildcard,
 * and the generated description index only knows components — `HvOption` lives
 * inside `Select`, and calling it missing would be this check being wrong.
 */
function exportedNames(): Set<string> {
  if (cached) return cached;
  const program = ts.createProgram([CORE], {
    target: ts.ScriptTarget.Latest,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    jsx: ts.JsxEmit.ReactJSX,
    noEmit: true,
    skipLibCheck: true,
  });
  const checker = program.getTypeChecker();
  const source = program.getSourceFile(CORE);
  const symbol = source && checker.getSymbolAtLocation(source);
  cached = new Set(
    symbol ? checker.getExportsOfModule(symbol).map((s) => s.getName()) : [],
  );
  return cached;
}

/** The named imports a file takes from the UI Kit that the package does not have. */
export function unresolved(file: string): string[] {
  const source = ts.createSourceFile(
    file,
    fs.readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const known = exportedNames();
  if (known.size === 0) return [];

  const missing: string[] = [];
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement)) continue;
    const spec = statement.moduleSpecifier.getText().replace(/['"]/g, "");
    if (!UIKIT.test(spec)) continue;
    const bindings = statement.importClause?.namedBindings;
    if (!bindings || !ts.isNamedImports(bindings)) continue;
    for (const element of bindings.elements) {
      // `import type` is erased; only value imports can fail at runtime.
      if (element.isTypeOnly || statement.importClause?.isTypeOnly) continue;
      const name = (element.propertyName ?? element.name).getText();
      if (!known.has(name)) missing.push(name);
    }
  }
  return missing;
}
