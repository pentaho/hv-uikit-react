import type { Finding } from "virtual:baseline-scores";
import { HvTag, HvTypography } from "@pentaho/uikit-react-core";

/**
 * One mistake, repeated, is one mistake.
 *
 * Arm 1 of the responsive layout scores ten. Nine of those are the same v6
 * breakpoint API on three identical columns: the arm made two distinct errors,
 * not ten. Counting occurrences makes a repetitive mistake look worse than a
 * varied one, so the list groups what repeats and both numbers are shown.
 */
export interface Grouped {
  category: string;
  detail: string;
  lines: number[];
}

export function group(findings: Finding[]): Grouped[] {
  const by = new Map<string, Grouped>();
  for (const f of findings) {
    const key = `${f.category} ${f.detail}`;
    const seen = by.get(key);
    if (seen) seen.lines.push(f.line);
    else
      by.set(key, { category: f.category, detail: f.detail, lines: [f.line] });
  }
  return [...by.values()];
}

export function Findings({ findings }: { findings: Finding[] }) {
  if (findings.length === 0)
    return (
      <div className="px-sm py-xs border-t-1 border-t-solid border-border">
        <HvTag type="semantic" color="positive" size="xs" label="0 findings" />
      </div>
    );

  return (
    <ul className="list-none m-0 p-0 flex flex-col">
      {group(findings).map((g) => (
        <li
          key={`${g.category}-${g.detail}`}
          className="flex items-baseline gap-xs px-sm py-xxs border-t-1 border-t-solid border-border"
        >
          <HvTypography
            variant="caption2"
            className="text-negative w-88px shrink-0"
          >
            {g.category}
          </HvTypography>
          <HvTypography
            variant="caption2"
            className="min-w-0 flex-1 break-words"
          >
            {g.detail}
          </HvTypography>
          <HvTypography
            variant="caption2"
            className="text-textSubtle shrink-0 tabular-nums"
          >
            {g.lines.length > 1 ? `x${g.lines.length}` : `L${g.lines[0]}`}
          </HvTypography>
        </li>
      ))}
    </ul>
  );
}

/**
 * The headline for a cell with room only for a number: distinct problems, with
 * the occurrence count beside it when the two differ.
 */
export function FindingsTotal({
  findings,
  compiler,
}: {
  findings: Finding[];
  compiler: { errors: number };
}) {
  // An arm the compiler rejects has no style worth comparing: the agent has not
  // finished, and a low score on code that does not build is not a result.
  if (compiler.errors)
    return (
      <HvTag
        type="semantic"
        color="warning"
        size="xs"
        label="does not compile"
      />
    );

  const distinct = group(findings).length;
  return (
    <div className="flex items-center justify-center gap-xxs">
      <HvTag
        type="semantic"
        color={distinct === 0 ? "positive" : "negative"}
        size="xs"
        label={String(distinct)}
      />
      {findings.length > distinct ? (
        <HvTypography
          variant="caption2"
          className="text-textSubtle tabular-nums"
        >
          x{findings.length}
        </HvTypography>
      ) : null}
    </div>
  );
}
