import type { Finding } from "virtual:baseline-scores";
import { HvTag, HvTypography } from "@pentaho/uikit-react-core";

/**
 * What the scorer found, not just how much.
 *
 * A total says an arm is worse without saying how, and the categories mean
 * different things: ten `stale-api` is a model working from an old version,
 * ten `raw-element` is a model with no idea the design system exists. Reading
 * one as the other is the mistake this view exists to prevent.
 */
export function Findings({ findings }: { findings: Finding[] }) {
  if (findings.length === 0)
    return (
      <div className="p-sm">
        <HvTag type="semantic" color="positive" size="xs" label="0 findings" />
      </div>
    );

  return (
    <ul className="list-none m-0 p-0 flex flex-col">
      {findings.map((f) => (
        <li
          key={`${f.category}-${f.line}-${f.detail}`}
          className="flex items-baseline gap-xs px-sm py-xxs border-t-1 border-t-solid border-border"
        >
          <HvTypography
            variant="caption2"
            className="text-negative w-88px shrink-0"
          >
            {f.category}
          </HvTypography>
          <HvTypography
            variant="caption2"
            className="text-textSubtle w-32px shrink-0 text-right"
          >
            L{f.line}
          </HvTypography>
          <HvTypography variant="caption2" className="min-w-0 break-words">
            {f.detail}
          </HvTypography>
        </li>
      ))}
    </ul>
  );
}

/** The total, for places that only have room for a number. */
export function FindingsTotal({ findings }: { findings: Finding[] }) {
  return (
    <HvTag
      type="semantic"
      color={findings.length === 0 ? "positive" : "negative"}
      size="xs"
      label={String(findings.length)}
    />
  );
}
