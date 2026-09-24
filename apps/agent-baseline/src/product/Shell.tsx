import type { ReactNode } from "react";
import { HvButton, HvTypography } from "@pentaho/uikit-react-core";

export type Section = "overview" | "pipelines" | "settings" | "review";

const NAV: { id: Section; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "pipelines", label: "Pipelines" },
  { id: "settings", label: "Settings" },
  { id: "review", label: "Baseline review" },
];

interface ShellProps {
  active: Section;
  onNavigate: (section: Section) => void;
  children: ReactNode;
}

/**
 * The application frame. Spacing and colour come from utility classes and theme
 * tokens — this file is the house style an agent writing into this app is meant
 * to pick up on.
 */
export function Shell({ active, onNavigate, children }: ShellProps) {
  return (
    <div className="flex flex-col h-screen bg-bgPage">
      <header className="flex items-center gap-md px-md h-56px bg-bgContainer border-b-1 border-b-solid border-border">
        <HvTypography variant="title4">Data Operations</HvTypography>
        <HvTypography variant="caption1" className="text-textSubtle">
          europe-west
        </HvTypography>
      </header>

      <div className="flex flex-1 min-h-0">
        <nav className="w-220px shrink-0 bg-bgContainer border-r-1 border-r-solid border-border py-sm">
          {NAV.map((item) => (
            <HvButton
              key={item.id}
              variant={active === item.id ? "primarySubtle" : "ghost"}
              aria-current={active === item.id ? "page" : undefined}
              onClick={() => onNavigate(item.id)}
              className="w-full justify-start px-md"
            >
              {item.label}
            </HvButton>
          ))}
        </nav>

        <main className="flex-1 min-w-0 overflow-auto p-lg">{children}</main>
      </div>
    </div>
  );
}
