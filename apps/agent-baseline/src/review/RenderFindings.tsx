import { useEffect } from "react";
import { HvTag, HvTypography } from "@pentaho/uikit-react-core";

import { uikitRules, type RenderFinding } from "../../baseline/rules.ts";

/**
 * What the arm's output does once it is on screen, measured on screen.
 *
 * The scorer, `tsc` and `validate` all read the arm's source. This reads the
 * DOM the arm produced, which is the only place some defects exist at all: a
 * `heading-order` violation in `arm3-lookup/1-form-panel.tsx` passes all three
 * static layers and is visible here.
 *
 * It runs the same rules as `npm run spike:render` — `axe-core` for
 * accessibility, `baseline/rules.ts` for what axe has no rule for — rather than
 * a browser reimplementation of them, for the reason the scorer is shared too:
 * a second copy could disagree, and then neither could be trusted.
 */
/**
 * axe refuses to run twice at once, and every arm panel asks at the same time.
 *
 * Without this the first probe wins and the rest reject, which showed up as two
 * of three panels stuck on "Measuring…" forever. Each run waits for the one
 * before it; a failure does not poison the chain.
 */
let queue: Promise<unknown> = Promise.resolve();
function serialize<T>(work: () => Promise<T>): Promise<T> {
  const next = queue.then(work, work);
  queue = next.catch(() => undefined);
  return next;
}

async function check(scope: string): Promise<RenderFinding[]> {
  // Lazy, and only in this dev-only viewer: axe is well over a megabyte, and
  // nothing should pay for it until a panel actually asks.
  const axe = (await import("axe-core")).default;
  const el = document.querySelector(scope);
  if (!el) return [];

  const results = await serialize(() => axe.run(el));
  const a11y = results.violations.flatMap((v) =>
    v.nodes.map((node) => {
      const data = node.any.find((c) => c.id === "color-contrast")?.data as
        | { contrastRatio?: number; expectedContrastRatio?: string }
        | undefined;
      return {
        rule: v.id,
        detail: data?.contrastRatio
          ? `${data.contrastRatio}:1 against ${data.expectedContrastRatio} required`
          : v.help,
        where: node.target.join(" "),
      };
    }),
  );
  return [...a11y, ...uikitRules(scope)];
}

/**
 * Renders nothing; reports what it measured.
 *
 * It is mounted *inside* the panel's `Suspense` boundary on purpose. An effect
 * in the parent can run before a lazy child has resolved, and would then
 * measure an empty container and report it clean — the same failure as checking
 * a screen the router never reaches.
 */
export function RenderProbe({
  scope,
  onResult,
}: {
  scope: string;
  onResult: (findings: RenderFinding[]) => void;
}) {
  useEffect(() => {
    let live = true;
    // One frame, so the specimen's styles are resolved before anything reads a
    // computed colour off it.
    const raf = requestAnimationFrame(() => {
      check(scope).then(
        (findings) => live && onResult(findings),
        // Reported rather than swallowed: a panel that silently never reports
        // is indistinguishable from one that measured and found nothing.
        (error: Error) =>
          live &&
          onResult([
            { rule: "probe-failed", detail: error.message, where: scope },
          ]),
      );
    });
    return () => {
      live = false;
      cancelAnimationFrame(raf);
    };
  }, [scope, onResult]);
  return null;
}

/** The measured findings, grouped the way the scorer's are. */
export function RenderFindingsList({
  findings,
}: {
  findings: RenderFinding[] | null;
}) {
  if (findings === null)
    return (
      <div className="px-sm py-xs border-t-1 border-t-solid border-border">
        <HvTypography variant="caption2">Measuring…</HvTypography>
      </div>
    );

  if (findings.length === 0)
    return (
      <div className="px-sm py-xs border-t-1 border-t-solid border-border flex items-center gap-xs">
        <HvTag type="semantic" color="positive" size="xs" label="0 rendered" />
        <HvTypography variant="caption2">
          nothing the page alone could tell us
        </HvTypography>
      </div>
    );

  return (
    <ul className="list-none m-0 p-0 flex flex-col">
      {findings.map((f) => (
        <li
          key={`${f.rule}-${f.detail}-${f.where}`}
          className="flex items-baseline gap-xs px-sm py-xxs border-t-1 border-t-solid border-border"
        >
          <HvTypography
            variant="caption2"
            className="text-warning w-88px shrink-0"
          >
            {f.rule}
          </HvTypography>
          <HvTypography
            variant="caption2"
            className="min-w-0 flex-1 break-words"
          >
            {f.detail}
          </HvTypography>
        </li>
      ))}
    </ul>
  );
}

/** A count for a cell with room for one number. */
export function RenderTotal({
  findings,
}: {
  findings: RenderFinding[] | null;
}) {
  if (findings === null)
    return <HvTypography variant="caption2">…</HvTypography>;
  return (
    <HvTag
      type="semantic"
      color={findings.length === 0 ? "positive" : "warning"}
      size="xs"
      label={String(findings.length)}
    />
  );
}
