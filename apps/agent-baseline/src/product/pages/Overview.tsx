import { HvCard, HvCardContent, HvTypography } from "@pentaho/uikit-react-core";

import { pipelines, statusLabel, type Pipeline } from "../data";

/**
 * Semantic colour by utility class, never a literal.
 *
 * It lives in this file rather than in `data.ts` because UnoCSS only scans
 * `.tsx`. A class name written in a `.ts` module reaches the DOM as an attribute
 * with no rule behind it, which fails silently — the element just renders
 * unstyled.
 */
const STATUS_DOT: Record<Pipeline["status"], string> = {
  healthy: "bg-positive",
  degraded: "bg-warning",
  failed: "bg-negative",
};

interface MetricProps {
  label: string;
  value: string;
  hint: string;
}

/** A single KPI. Cards are not nested — the doc file is explicit about that. */
function Metric({ label, value, hint }: MetricProps) {
  return (
    <HvCard bgcolor="bgContainer" className="flex-1 min-w-200px">
      <HvCardContent>
        <HvTypography variant="label" className="text-textSubtle">
          {label}
        </HvTypography>
        <HvTypography variant="title2" component="p" className="mt-xs">
          {value}
        </HvTypography>
        <HvTypography variant="caption1" className="text-textSubtle mt-xs">
          {hint}
        </HvTypography>
      </HvCardContent>
    </HvCard>
  );
}

export function Overview() {
  const failing = pipelines.filter((p) => p.status !== "healthy");
  const records = pipelines.reduce((n, p) => n + p.records, 0);

  return (
    <div className="flex flex-col gap-lg">
      <HvTypography variant="title3" component="h1">
        Overview
      </HvTypography>

      <div className="flex flex-wrap gap-md">
        <Metric
          label="Pipelines"
          value={String(pipelines.length)}
          hint="across 3 regions"
        />
        <Metric
          label="Needs attention"
          value={String(failing.length)}
          hint="degraded or failed"
        />
        <Metric
          label="Records today"
          value={records.toLocaleString("en-GB")}
          hint="+4.1% on yesterday"
        />
      </div>

      <section className="flex flex-col gap-sm">
        <HvTypography variant="title4" component="h2">
          Needs attention
        </HvTypography>
        {failing.map((p) => (
          <div
            key={p.id}
            className="flex items-center gap-sm p-sm bg-bgContainer border-1 border-solid border-border"
          >
            <span
              aria-hidden
              className={`w-8px h-8px rounded-full shrink-0 ${STATUS_DOT[p.status]}`}
            />
            <HvTypography variant="body" className="flex-1">
              {p.name}
            </HvTypography>
            <HvTypography variant="caption1" className="text-textSubtle">
              {statusLabel[p.status]} · {p.lastRun}
            </HvTypography>
          </div>
        ))}
      </section>
    </div>
  );
}
