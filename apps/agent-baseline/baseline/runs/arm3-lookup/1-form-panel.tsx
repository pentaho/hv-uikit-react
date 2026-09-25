import { useState } from "react";
import {
  HvActionBar,
  HvButton,
  HvInput,
  HvOption,
  HvPanel,
  HvSelect,
  HvTypography,
} from "@pentaho/uikit-react-core";

export interface SettingsPanelValues {
  /** The free-text name of the workspace. */
  name: string;
  /** The selected refresh interval. */
  refreshInterval: string;
}

export interface SettingsPanelProps {
  /** Panel title. */
  title?: string;
  /** Initial values, used to seed the form and to reset it on cancel. */
  initialValues?: SettingsPanelValues;
  /** Called with the current values when the user saves. */
  onSave?: (values: SettingsPanelValues) => void;
  /** Called when the user cancels. The form is reset to `initialValues`. */
  onCancel?: () => void;
}

const refreshOptions = [
  { value: "1m", label: "Every minute" },
  { value: "5m", label: "Every 5 minutes" },
  { value: "1h", label: "Every hour" },
];

const defaultValues: SettingsPanelValues = {
  name: "",
  refreshInterval: "5m",
};

/** A settings panel with a labelled text field, a dropdown, and Save/Cancel actions. */
export default function SettingsPanel(props: SettingsPanelProps) {
  const {
    title = "Settings",
    initialValues = defaultValues,
    onSave,
    onCancel,
  } = props;

  const [values, setValues] = useState<SettingsPanelValues>(initialValues);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSave?.(values);
  };

  const handleCancel = () => {
    setValues(initialValues);
    onCancel?.();
  };

  return (
    <HvPanel className="w-360px">
      <form className="flex flex-col gap-sm" onSubmit={handleSubmit}>
        <HvTypography variant="title4">{title}</HvTypography>
        <HvInput
          required
          name="name"
          label="Workspace name"
          placeholder="Enter a name"
          value={values.name}
          onChange={(_evt, value) =>
            setValues((prev) => ({ ...prev, name: value }))
          }
        />
        <HvSelect
          required
          name="refreshInterval"
          label="Refresh interval"
          placeholder="Select an interval"
          value={values.refreshInterval}
          onChange={(_evt, value) =>
            setValues((prev) => ({
              ...prev,
              refreshInterval: (value as string) ?? "",
            }))
          }
        >
          {refreshOptions.map((option) => (
            <HvOption key={option.value} value={option.value}>
              {option.label}
            </HvOption>
          ))}
        </HvSelect>
        <HvActionBar className="flex gap-xs justify-end">
          <HvButton variant="secondaryGhost" onClick={handleCancel}>
            Cancel
          </HvButton>
          <HvButton type="submit" variant="primary">
            Save
          </HvButton>
        </HvActionBar>
      </form>
    </HvPanel>
  );
}
