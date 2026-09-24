import { useState } from "react";
import { HvProvider, pentaho } from "@pentaho/uikit-react-core";

import { Overview } from "./product/pages/Overview";
import { Pipelines } from "./product/pages/Pipelines";
import { Settings } from "./product/pages/Settings";
import { Shell, type Section } from "./product/Shell";
import { BaselineReview } from "./review/BaselineReview";

const PAGES: Record<Section, () => JSX.Element> = {
  overview: Overview,
  pipelines: Pipelines,
  settings: Settings,
  review: BaselineReview,
};

export default function App() {
  const [section, setSection] = useState<Section>("overview");
  const Page = PAGES[section];

  return (
    <HvProvider theme={pentaho}>
      <Shell active={section} onNavigate={setSection}>
        <Page />
      </Shell>
    </HvProvider>
  );
}
