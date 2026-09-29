import { useState } from "react";
import {
  HvButton,
  HvInput,
  HvOption,
  HvPanel,
  HvSelect,
  HvSwitch,
  HvTypography,
} from "@pentaho/uikit-react-core";

/**
 * The house pattern for a form: a panel, a heading, stacked fields, and actions
 * right-aligned at the end. Scenario 1 asks an agent for this shape, so what it
 * writes can be compared against something the team already does.
 */
export function Settings() {
  const [name, setName] = useState("Sensor ingest — EU");
  const [retention, setRetention] = useState("30");
  const [alerts, setAlerts] = useState(true);
  const [saved, setSaved] = useState(false);

  return (
    <div className="flex flex-col gap-md max-w-560px">
      <HvTypography variant="title3" component="h1">
        Settings
      </HvTypography>

      <HvPanel className="flex flex-col gap-md p-md">
        <HvInput
          label="Pipeline name"
          value={name}
          onChange={(_evt, value) => setName(value)}
        />

        <HvSelect
          label="Retention"
          value={retention}
          onChange={(_evt, value) => setRetention(value as string)}
        >
          <HvOption value="7">7 days</HvOption>
          <HvOption value="30">30 days</HvOption>
          <HvOption value="365">1 year</HvOption>
        </HvSelect>

        <HvSwitch
          label="Alert on failure"
          checked={alerts}
          onChange={(_evt, checked) => setAlerts(checked)}
        />

        <div className="flex justify-end gap-xs">
          <HvButton variant="secondarySubtle" onClick={() => setSaved(false)}>
            Cancel
          </HvButton>
          <HvButton variant="primary" onClick={() => setSaved(true)}>
            Save
          </HvButton>
        </div>

        {saved && (
          <HvTypography variant="caption1" className="text-textSubtle">
            Saved.
          </HvTypography>
        )}
      </HvPanel>
    </div>
  );
}
