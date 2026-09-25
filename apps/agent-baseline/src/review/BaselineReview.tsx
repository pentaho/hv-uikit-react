import { useState } from "react";
import {
  HvButton,
  HvTable,
  HvTableBody,
  HvTableCell,
  HvTableContainer,
  HvTableHead,
  HvTableRow,
  HvTypography,
} from "@pentaho/uikit-react-core";

import { ArmPanel } from "./ArmPanel";
import { FindingsTotal } from "./Findings";
import { findRun } from "./runs";
import { ARMS, SCENARIOS, type Scenario } from "./scenarios";

/** What the scenario is for, in the words the results have to be read with. */
const MEASURES: Record<Scenario["measures"], { label: string; why: string }> = {
  missing: {
    label: "missing context",
    why: "the claim under test: the agent lacks something the context supplies",
  },
  stale: {
    label: "stale knowledge",
    why: "a control: the migration guide addresses this, not component descriptions",
  },
  gap: {
    label: "context gap",
    why: "the context has no answer to supply, so this measures coverage",
  },
};

/**
 * Every scenario against every arm, in one table.
 *
 * Reading the experiment one scenario at a time hides its shape — which arms
 * were recorded, where the difference is, and how much of the grid is still empty. The
 * blanks are the point as much as the numbers.
 */
function Matrix({
  selected,
  onSelect,
}: {
  selected: Scenario;
  onSelect: (s: Scenario) => void;
}) {
  return (
    <HvTableContainer>
      <HvTable>
        <HvTableHead>
          <HvTableRow>
            <HvTableCell>Scenario</HvTableCell>
            <HvTableCell>Measures</HvTableCell>
            {ARMS.map((a) => (
              <HvTableCell key={a.id} align="center">
                {a.label}
              </HvTableCell>
            ))}
          </HvTableRow>
        </HvTableHead>
        <HvTableBody>
          {SCENARIOS.map((s) => (
            <HvTableRow key={s.id} selected={s.id === selected.id} hover>
              <HvTableCell>
                {/* A button, not a click handler on the row: a row is not
                    focusable, so keyboard users could not pick a scenario at
                    all, and the selected background alone is nearly invisible. */}
                <HvButton
                  variant={s.id === selected.id ? "primarySubtle" : "ghost"}
                  aria-current={s.id === selected.id ? "true" : undefined}
                  onClick={() => onSelect(s)}
                >
                  {s.title}
                </HvButton>
              </HvTableCell>
              <HvTableCell>
                <HvTypography variant="caption2" className="text-textSubtle">
                  {MEASURES[s.measures].label}
                </HvTypography>
              </HvTableCell>
              {ARMS.map((a) => {
                const run = findRun(a.id, s.slug);
                return (
                  <HvTableCell key={a.id} align="center">
                    {run?.findings ? (
                      <FindingsTotal
                        findings={run.findings}
                        unresolved={run.unresolved}
                      />
                    ) : (
                      <HvTypography
                        variant="caption2"
                        className="text-textSubtle"
                      >
                        —
                      </HvTypography>
                    )}
                  </HvTableCell>
                );
              })}
            </HvTableRow>
          ))}
        </HvTableBody>
      </HvTable>
    </HvTableContainer>
  );
}

export function BaselineReview() {
  const [selected, setSelected] = useState<Scenario>(SCENARIOS[0]);

  return (
    <div className="flex flex-col gap-md">
      <div>
        <HvTypography variant="title3">Baseline review</HvTypography>
        <HvTypography variant="body" className="text-textSubtle mt-xs">
          Every arm rendered beside what the scorer found in it. The scores come
          from the function <code>npm run spike:score</code> calls, so the two
          cannot drift apart. A dash means nobody has recorded that arm.
        </HvTypography>
      </div>

      <Matrix selected={selected} onSelect={setSelected} />

      <div className="flex flex-col gap-xxs p-sm bg-bgContainer border-1 border-solid border-border">
        <HvTypography variant="label">{selected.title}</HvTypography>
        <HvTypography variant="body">{selected.brief}</HvTypography>
        <HvTypography variant="caption1" className="text-textSubtle">
          Off-system tells: {selected.tells}
        </HvTypography>
        <HvTypography variant="caption1" className="text-textSubtle">
          Measures <strong>{MEASURES[selected.measures].label}</strong> —{" "}
          {MEASURES[selected.measures].why}
        </HvTypography>
      </div>

      <div className="flex gap-md flex-wrap items-start">
        {ARMS.map((arm) => (
          <ArmPanel key={arm.id} arm={arm} scenario={selected} />
        ))}
      </div>
    </div>
  );
}
