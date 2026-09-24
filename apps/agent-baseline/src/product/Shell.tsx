import type { ReactNode } from "react";
import {
  HvHeader,
  HvHeaderActions,
  HvHeaderBrand,
  HvVerticalNavigation,
  HvVerticalNavigationTree,
  type NavigationData,
} from "@pentaho/uikit-react-core";
import { BarChart, Home, Settings, Storage } from "@pentaho/uikit-react-icons";

export type Section = "overview" | "pipelines" | "settings" | "review";

const NAV: NavigationData[] = [
  { id: "overview", label: "Overview", icon: <Home /> },
  { id: "pipelines", label: "Pipelines", icon: <Storage /> },
  { id: "settings", label: "Settings", icon: <Settings /> },
  { id: "review", label: "Baseline review", icon: <BarChart /> },
];

interface ShellProps {
  active: Section;
  onNavigate: (section: Section) => void;
  children: ReactNode;
}

/**
 * The application frame: a header across the top and a vertical navigation down
 * the side, laid out on a grid that keeps both fixed while the content scrolls.
 *
 * This is the shape `@pentaho/app-shell-ui` produces, built from the same two
 * components it uses. The shell itself is not what this app is demonstrating —
 * an agent writing a page here should find an ordinary layout, not a
 * micro-frontend host.
 */
export function Shell({ active, onNavigate, children }: ShellProps) {
  return (
    <div className="h-screen overflow-hidden grid grid-cols-[auto_1fr] grid-rows-[auto_1fr] [grid-template-areas:'vnav_header''vnav_main']">
      <div className="[grid-area:vnav]">
        <HvVerticalNavigation open useIcons className="h-full">
          <HvVerticalNavigationTree
            aria-label="Sections"
            collapsible={false}
            selected={active}
            onChange={(_evt, item) => onNavigate(item.id as Section)}
            data={NAV}
          />
        </HvVerticalNavigation>
      </div>

      <HvHeader position="relative" className="[grid-area:header]">
        <HvHeaderBrand name="Data Operations" />
        <HvHeaderActions>
          <span className="text-textSubtle pr-sm">europe-west</span>
        </HvHeaderActions>
      </HvHeader>

      <main className="[grid-area:main] overflow-y-auto p-lg">{children}</main>
    </div>
  );
}
