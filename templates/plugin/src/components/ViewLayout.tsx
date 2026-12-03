// The layout every view of the plugin shares, as Pentaho 11.1's own pages (Browse Files, Scheduler, Data Connections)
// lay theirs out. The App Shell gives the 48px header and no gutters (mainPanel disableGutters, like the platform's
// own plugins), so the view draws its own header band: a white (bgContainer) band across the main panel with a 1px
// border rule below it, padded space.md, holding the h1 (title3 style), the one-line description below it and the
// page-wide actions on the right (create, or Refresh on a list with nothing to create). Below the band, the content
// area on the page background (bgPage, down to the panel's bottom), padded space.md, stacks its cards space.md apart:
// a list is one bordered card with its toolbar row (search left, filters right), a divider, the table and pagination.
import type { ReactNode } from "react";
import { HvTypography } from "@pentaho/uikit-react-core";

export function ViewLayout({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: string;
  /** The page-wide actions (an HvButton, or a few) at the band's right: create, or Refresh. */
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-[calc(100dvh-var(--headerHeight))] flex-col">
      <div className="flex flex-wrap items-center justify-between gap-md border-b border-b-solid border-border bg-bgContainer p-md">
        <div className="flex flex-col gap-xxs">
          <HvTypography variant="title3" component="h1">
            {title}
          </HvTypography>
          {description ? <HvTypography>{description}</HvTypography> : null}
        </div>
        {actions ? (
          <div className="flex flex-wrap items-center gap-sm">{actions}</div>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col gap-md bg-bgPage p-md">
        {children}
      </div>
    </div>
  );
}
