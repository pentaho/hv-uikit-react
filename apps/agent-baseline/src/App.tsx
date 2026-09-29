import { useEffect, useState } from "react";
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

const read = (): Section => {
  const id = globalThis.location.hash.slice(1) as Section;
  return id in PAGES ? id : "overview";
};

/**
 * The section lives in the URL hash rather than in component state.
 *
 * It was `useState`, which made three of the four screens unaddressable: every
 * URL rendered Overview, so `spike:render http://localhost:5199/review` checked
 * Overview and reported it clean. A screen a tool cannot navigate to is a screen
 * nothing checks. The hash is the smallest thing that makes each one a target,
 * and it makes the app deep-linkable, which it should have been anyway.
 */
function useSection(): [Section, (s: Section) => void] {
  const [section, setSection] = useState(read);
  useEffect(() => {
    const sync = () => setSection(read());
    globalThis.addEventListener("hashchange", sync);
    return () => globalThis.removeEventListener("hashchange", sync);
  }, []);
  return [
    section,
    (s) => {
      globalThis.location.hash = s;
    },
  ];
}

export default function App() {
  const [section, navigate] = useSection();
  const Page = PAGES[section];

  return (
    <HvProvider theme={pentaho}>
      <Shell active={section} onNavigate={navigate}>
        <Page />
      </Shell>
    </HvProvider>
  );
}
