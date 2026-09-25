/// <reference types="vite/client" />
/// <reference types="unocss/vite" />

declare module "virtual:baseline-scores" {
  // Imported from the scorer rather than restated: a second copy of the shape
  // could disagree with the one the findings actually have.
  import type { Finding } from "../baseline/score.ts";
  import type { CompilerReport } from "../baseline/typecheck.ts";

  export type { Finding, CompilerReport };

  /** Keyed by `<arm>/<file>.tsx`, scored in Node by the function the CLI uses. */
  const scores: Record<
    string,
    { findings: Finding[]; compiler: CompilerReport }
  >;
  export default scores;
}
