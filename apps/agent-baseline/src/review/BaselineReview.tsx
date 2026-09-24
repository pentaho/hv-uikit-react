import { useState } from "react";
import { HvTab, HvTabs, HvTypography } from "@pentaho/uikit-react-core";

import { ArmPanel } from "./ArmPanel";
import { findRun } from "./runs";
import { ARMS, SCENARIOS } from "./scenarios";

export function BaselineReview() {
  const [index, setIndex] = useState(0);
  const selected = SCENARIOS[index];
  const recorded = ARMS.filter((a) => findRun(a.id, selected.slug)).length;

  return (
    <div className="flex flex-col gap-md">
      <div>
        <HvTypography variant="title3">Baseline review</HvTypography>
        <HvTypography variant="body" className="text-textSubtle mt-xs">
          Each arm rendered beside its score. The score is produced in Node by
          the same function <code>npm run spike:score</code> calls, so the two
          cannot drift apart.
        </HvTypography>
      </div>

      <HvTabs
        value={index}
        onChange={(_evt, value) => setIndex(value as number)}
      >
        {SCENARIOS.map((s) => (
          <HvTab key={s.id} label={s.title} />
        ))}
      </HvTabs>

      <div className="flex flex-col gap-xs p-sm bg-bgContainer border-1 border-solid border-border">
        <HvTypography variant="body">{selected.brief}</HvTypography>
        <HvTypography variant="caption1" className="text-textSubtle">
          Off-system tells: {selected.tells}
        </HvTypography>
        <HvTypography variant="caption2" className="text-textSubtle">
          {recorded} of {ARMS.length} arms recorded
        </HvTypography>
      </div>

      <div className="flex gap-md flex-wrap items-stretch">
        {ARMS.map((arm) => (
          <ArmPanel key={arm.id} arm={arm} scenario={selected} />
        ))}
      </div>
    </div>
  );
}
