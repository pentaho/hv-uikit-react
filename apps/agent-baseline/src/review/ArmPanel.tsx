import { lazy, Suspense, useMemo, useState } from "react";
import type { Finding } from "virtual:baseline-scores";
import {
  HvButton,
  HvLoading,
  HvTag,
  HvTypography,
} from "@pentaho/uikit-react-core";

import { ErrorBoundary } from "./ErrorBoundary";
import { findRun, runPath } from "./runs";
import type { Arm, Scenario } from "./scenarios";

/**
 * Findings by category, because the split says more than the total: ten
 * `stale-api` and ten `raw-element` are the same number and different problems.
 * Categories are whatever the scorer emitted — listing them here would be a
 * second copy to keep in step with it.
 */
function Findings({ findings }: { findings: Finding[] }) {
  if (findings.length === 0)
    return (
      <HvTag type="semantic" color="positive" size="xs" label="0 findings" />
    );

  const byCategory = findings.reduce<Record<string, number>>((acc, f) => {
    acc[f.category] = (acc[f.category] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <div className="flex gap-xs flex-wrap">
      {Object.entries(byCategory).map(([category, n]) => (
        <HvTag
          key={category}
          type="semantic"
          color="negative"
          size="xs"
          label={`${category} · ${n}`}
        />
      ))}
    </div>
  );
}

export function ArmPanel({ arm, scenario }: { arm: Arm; scenario: Scenario }) {
  const [showSource, setShowSource] = useState(false);

  const run = findRun(arm.id, scenario.slug);
  const load = run?.load;
  // Recreating the lazy component every render would remount the arm, and an
  // arm that remounts on every keystroke never finishes loading.
  const Generated = useMemo(() => (load ? lazy(load) : null), [load]);

  return (
    <section className="flex-1 min-w-320px flex flex-col border-1 border-solid border-border bg-bgContainer">
      <header className="flex items-start justify-between gap-sm p-sm border-b-1 border-b-solid border-border">
        <div>
          <HvTypography variant="label">{arm.label}</HvTypography>
          <HvTypography variant="caption1" className="text-textSubtle">
            {arm.hint}
          </HvTypography>
        </div>
        {run?.findings ? <Findings findings={run.findings} /> : null}
      </header>

      <div className="p-md flex-1 min-h-160px">
        {!run || !Generated ? (
          <div className="flex flex-col gap-xs h-full justify-center items-start">
            <HvTypography variant="body" className="text-textSubtle">
              Not recorded.
            </HvTypography>
            <HvTypography variant="caption1" className="text-textSubtle">
              Generate into <code>{runPath(arm.id, scenario.slug)}</code>.
            </HvTypography>
          </div>
        ) : (
          <ErrorBoundary
            key={run.path}
            fallback={(error) => (
              <div className="flex flex-col gap-xs">
                <HvTag
                  type="semantic"
                  color="negative"
                  size="xs"
                  label="does not render"
                />
                <HvTypography variant="caption1" className="text-textSubtle">
                  {error.message}
                </HvTypography>
              </div>
            )}
          >
            <Suspense fallback={<HvLoading small />}>
              <Generated {...(scenario.props ?? {})} />
            </Suspense>
          </ErrorBoundary>
        )}
      </div>

      {run ? (
        <footer className="border-t-1 border-t-solid border-border">
          <HvButton
            variant="secondaryGhost"
            size="sm"
            onClick={() => setShowSource((v) => !v)}
          >
            {showSource ? "Hide source" : "Show source"}
          </HvButton>
          {showSource ? (
            <pre className="m-0 p-sm overflow-auto max-h-320px text-11px bg-bgPage">
              {run.source}
            </pre>
          ) : null}
        </footer>
      ) : null}
    </section>
  );
}
