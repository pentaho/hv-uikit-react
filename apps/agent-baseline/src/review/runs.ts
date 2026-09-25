import type { ComponentType } from "react";
import scores, { type Finding } from "virtual:baseline-scores";

/**
 * The one place that knows where a recorded run lives.
 *
 * The glob pattern, the module key and the score key are three spellings of the
 * same fact. Spreading them across the components that need them is how they
 * drift, so they are resolved here and nowhere else. Vite requires the pattern
 * to be a literal at each call, which is the only repetition left.
 */
const modules = import.meta.glob<{
  default: ComponentType<Record<string, unknown>>;
}>("../../baseline/runs/*/*.tsx");

const sources = import.meta.glob<string>("../../baseline/runs/*/*.tsx", {
  query: "?raw",
  import: "default",
  eager: true,
});

export interface Run {
  /** As a reader would type it, not as the bundler spells it. */
  path: string;
  load: () => Promise<{ default: ComponentType<Record<string, unknown>> }>;
  source: string;
  /** Undefined only if a run exists that the scorer did not see. */
  findings: Finding[] | undefined;
  /** What `tsc` reports: a finding it also sees costs a round trip, not a bug. */
  compiler: { errors: number; first?: string };
}

/** Where a run belongs, recorded or not — the path to tell someone to write. */
export const runPath = (arm: string, slug: string) => `runs/${arm}/${slug}.tsx`;

/** The recorded run for an arm and scenario, or null if nobody has run it. */
export function findRun(arm: string, slug: string): Run | null {
  const file = `${arm}/${slug}.tsx`;
  const key = `../../baseline/runs/${file}`;
  // `in`, not a truthiness check: the glob's index signature types every lookup
  // as defined, so a missing run would otherwise read as present.
  if (!(key in modules)) return null;
  return {
    path: runPath(arm, slug),
    load: modules[key],
    source: sources[key],
    findings: scores[file]?.findings,
    compiler: scores[file]?.compiler ?? { errors: 0 },
  };
}
