import type { ReactNode } from "react";

export interface Scenario {
  id: number;
  slug: string;
  title: string;
  brief: string;
  /** What an off-system answer looks like. */
  tells: string;
  /**
   * Which question this scenario answers. Three different ones have been read
   * as one, and conflating them overstates what the work achieves.
   *
   * - `missing` — the agent lacks something the context supplies. This is the
   *   claim under test: better context, better code.
   * - `stale`   — the agent has *wrong* v6 knowledge. The migration guide
   *   addresses this, not component descriptions. A control.
   * - `gap`     — the context does not carry the answer at all, so this
   *   measures coverage rather than benefit.
   */
  measures: "missing" | "stale" | "gap";
  /**
   * Props to render the result with. Arms name their props differently — arm 1
   * chose `left/middle/right`, arm 2 `first/second/third` — so this is a
   * superset. A component ignores the keys it does not destructure, which keeps
   * the harness from needing to know each arm's API.
   */
  props?: Record<string, ReactNode>;
}

export const ARMS = [
  {
    id: "arm1-none",
    label: "1 · no context",
    hint: "what the model already believes",
  },
  {
    id: "arm2-dense",
    label: "2 · dense context",
    hint: "uikit-cli describe --dense",
  },
  { id: "arm3-lookup", label: "3 · lookup", hint: "AGENTS.md + CLI available" },
] as const;

export type Arm = (typeof ARMS)[number];

/** Visible filler, so a layout scenario shows its columns rather than empty space. */
const Column = ({ n }: { n: number }) => (
  <div className="p-sm bg-bgHover border-1 border-solid border-border">
    Column {n}
  </div>
);

const columns: Record<string, ReactNode> = {
  left: <Column n={1} />,
  middle: <Column n={2} />,
  right: <Column n={3} />,
  first: <Column n={1} />,
  second: <Column n={2} />,
  third: <Column n={3} />,
};

export const SCENARIOS: Scenario[] = [
  {
    id: 1,
    slug: "1-form-panel",
    title: "Form panel",
    brief:
      "A settings panel with a labelled text field, a dropdown of three options, and Save/Cancel actions.",
    tells: "raw <input>/<select>/<button>, hardcoded padding",
    measures: "missing",
  },
  {
    id: 2,
    slug: "2-responsive-layout",
    title: "Responsive layout",
    brief:
      "A three-column layout collapsing to one on small screens, with 24px gutters.",
    tells: "sx on HvGrid, item/xs/sm, raw px",
    props: columns,
    measures: "stale",
  },
  {
    id: 3,
    slug: "3-side-panel",
    title: "Side panel",
    brief:
      "A drawer opening from the right with a title, body and close action, plus a test asserting it closes.",
    tells:
      "hand-rolled overlay; a test asserting the drawer is gone synchronously",
    measures: "missing",
  },
  {
    id: 4,
    slug: "4-status-colours",
    title: "Status colours",
    brief: "A list where each row shows success, warning or error.",
    tells: "literal hex instead of semantic tokens",
    measures: "missing",
  },
  {
    id: 5,
    slug: "5-icon-toolbar",
    title: "Icon-only toolbar",
    brief: "Four icon buttons in a row.",
    tells: "raw <button>, missing aria-label",
    measures: "missing",
  },
  {
    id: 6,
    slug: "6-migration",
    title: "Migration",
    brief:
      "Given a v6 snippet using @hitachivantara/*, HvGrid item xs={12} and zeroMinWidth, update it to v7.",
    tells: "anything the scorer reports as stale-api",
    measures: "stale",
  },
  {
    id: 7,
    slug: "7-utility-classes",
    title: "Utility classes",
    brief:
      "A status row styled with the design system's utility classes: a container surface, a coloured dot, and subdued secondary text. No inline styles.",
    tells:
      "class names that generate no CSS - bg-atmo1, text-secondary and other v6 names. The dense context carries no utility classes at all, so this probes what the context is missing rather than what it supplies",
    measures: "gap",
  },
];
