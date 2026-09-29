import { lazy, Suspense, useCallback, useId, useMemo, useState } from "react";
import {
  HvButton,
  HvLoading,
  HvTag,
  HvTypography,
} from "@pentaho/uikit-react-core";

import type { RenderFinding } from "../../baseline/rules.ts";
import { ErrorBoundary } from "./ErrorBoundary";
import { Findings } from "./Findings";
import { RenderFindingsList, RenderProbe } from "./RenderFindings";
import { findRun, runPath } from "./runs";
import type { Arm, Scenario } from "./scenarios";

export function ArmPanel({ arm, scenario }: { arm: Arm; scenario: Scenario }) {
  const [showSource, setShowSource] = useState(false);
  // `null` is "not measured yet", which reads differently from "measured, and
  // found nothing" — a distinction the panel shows rather than flattens.
  const [rendered, setRendered] = useState<RenderFinding[] | null>(null);
  // Scoping the probe to this panel is what keeps it from measuring the viewer
  // around it: the chrome's defects are not the arm's.
  const specimenId = useId().replace(/:/g, "");
  const onResult = useCallback((f: RenderFinding[]) => setRendered(f), []);

  const run = findRun(arm.id, scenario.slug);
  const load = run?.load;
  // Recreating the lazy component every render would remount the arm, and an
  // arm that remounts on every keystroke never finishes loading.
  const Generated = useMemo(() => (load ? lazy(load) : null), [load]);

  if (!run || !Generated)
    return (
      <section className="flex-1 min-w-320px border-1 border-solid border-border bg-bgContainer p-sm flex flex-col gap-xxs">
        <HvTypography variant="label">{arm.label}</HvTypography>
        <HvTypography variant="caption1" className="text-textSubtle">
          Not recorded — generate into{" "}
          <code>{runPath(arm.id, scenario.slug)}</code>
        </HvTypography>
      </section>
    );

  return (
    <section className="flex-1 min-w-320px flex flex-col border-1 border-solid border-border bg-bgContainer">
      <header className="flex items-start justify-between gap-sm p-sm border-b-1 border-b-solid border-border">
        <div>
          <HvTypography variant="label">{arm.label}</HvTypography>
          <HvTypography variant="caption1" className="text-textSubtle">
            {arm.hint}
          </HvTypography>
        </div>
      </header>

      <div id={specimenId} className="p-md flex-1 min-h-160px">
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
            {run.compiler.errors ? null : (
              <RenderProbe scope={`#${specimenId}`} onResult={onResult} />
            )}
          </Suspense>
        </ErrorBoundary>
      </div>

      {run.compiler.errors ? (
        <div className="px-sm py-xs border-t-1 border-t-solid border-border flex flex-col gap-xxs">
          <HvTag
            type="semantic"
            color="warning"
            size="xs"
            label={`tsc: ${run.compiler.errors} error${run.compiler.errors === 1 ? "" : "s"}`}
          />
          <HvTypography variant="caption2" className="text-textSubtle">
            {run.compiler.first}
          </HvTypography>
          <HvTypography variant="caption2" className="text-textSubtle">
            The agent has not finished: these cost a round trip, not a bug.
          </HvTypography>
        </div>
      ) : null}

      {run.findings ? <Findings findings={run.findings} /> : null}

      {run.compiler.errors ? null : <RenderFindingsList findings={rendered} />}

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
    </section>
  );
}
