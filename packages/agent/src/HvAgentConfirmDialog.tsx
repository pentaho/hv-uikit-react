import {
  Fragment,
  useContext,
  useEffect,
  useId,
  useRef,
  useSyncExternalStore,
} from "react";
import {
  createClasses,
  HvButton,
  HvDialog,
  HvDialogActions,
  HvDialogContent,
  HvDialogTitle,
  HvTag,
  HvTypography,
  theme,
  useDefaultProps,
  type ExtractNames,
} from "@pentaho/uikit-react-core";

import type { HvAgentBridge } from "./bridge";
import { HvAgentContext } from "./context";
import { getHvAgentInternals } from "./internal";
import { isPlainObject } from "./schema";
import type { HvAgentPendingConfirmation, HvAgentRequest } from "./types";

const { staticClasses, useClasses } = createClasses("HvAgentConfirmDialog", {
  content: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    gap: theme.space.sm,
  },
  details: {
    display: "grid",
    gridTemplateColumns: "auto 1fr",
    columnGap: theme.space.sm,
    rowGap: theme.space.xxs,
    margin: 0,
  },
  value: { margin: 0, overflowWrap: "anywhere" },
  input: {
    display: "flex",
    flexDirection: "column",
    gap: theme.space.xxs,
    paddingTop: theme.space.xs,
    borderTop: `1px solid ${theme.colors.border}`,
    alignSelf: "stretch",
  },
});

export { staticClasses as agentConfirmDialogClasses };

export type HvAgentConfirmDialogClasses = ExtractNames<typeof useClasses>;

export interface HvAgentConfirmDialogProps {
  /** Defaults to the bridge of the nearest `HvAgentProvider`. */
  bridge?: HvAgentBridge;
  /** A Jss Object used to override or extend the styles applied to the component. */
  classes?: HvAgentConfirmDialogClasses;
  className?: string;
}

const noop = () => () => {};
const none = () => null;

/** How much of the agent's input the dialog shows. */
const MAX_TEXT = 160;
const MAX_FIELDS = 8;

const truncate = (text: string) =>
  text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT - 1)}…` : text;

const formatValue = (value: unknown) => {
  if (typeof value === "string") return truncate(value);
  if (
    Array.isArray(value) &&
    value.every((item) => item === null || typeof item !== "object")
  ) {
    return truncate(value.map(String).join(", "));
  }
  return truncate(JSON.stringify(value) ?? String(value));
};

/** The agent's input as label/value rows, whatever its type. */
const inputRows = (input: unknown): [string, string][] => {
  if (input === undefined) return [];
  if (!isPlainObject(input)) return [["Value", formatValue(input)]];
  const fields = Object.entries(input).filter(
    ([, value]) => value !== undefined,
  );
  const rows = fields
    .slice(0, MAX_FIELDS)
    .map(([key, value]): [string, string] => [key, formatValue(value)]);
  if (fields.length > MAX_FIELDS) {
    rows.push(["…", `${fields.length - MAX_FIELDS} more`]);
  }
  return rows;
};

/** "Deactivate 2 users?", or "Press “Reset”?" when the action has no label. */
const titleOf = (request: HvAgentRequest) => {
  const text =
    request.actionLabel === request.action
      ? `${request.action} “${request.label}”`
      : request.actionLabel;
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}?`;
};

/**
 * The default confirmation for actions that need a person: a UI Kit dialog
 * that asks the question, says what the agent asked for and on what, shows
 * its input, and waits for the action's button or Cancel (focused first).
 * `HvAgentProvider` renders it unless you pass `confirmDialog={false}`.
 */
export function HvAgentConfirmDialog(props: HvAgentConfirmDialogProps) {
  const {
    bridge: bridgeProp,
    classes: classesProp,
    className,
  } = useDefaultProps("HvAgentConfirmDialog", props);
  const { classes } = useClasses(classesProp);
  const context = useContext(HvAgentContext);
  const bridge = bridgeProp ?? context.bridge;
  const messageId = useId();
  const inputId = useId();

  const pending = useSyncExternalStore(
    bridge?.subscribe ?? noop,
    bridge?.getPendingConfirmation ?? none,
    none,
  );

  useEffect(
    () => (bridge ? getHvAgentInternals(bridge).attachConfirmUI() : undefined),
    [bridge],
  );

  // Keep the last request on screen while the dialog closes.
  const shown = useRef<HvAgentPendingConfirmation | null>(null);
  useEffect(() => {
    if (pending) shown.current = pending;
  }, [pending]);
  const request = (pending ?? shown.current)?.request;

  const answer = (approved: boolean) => pending?.resolve(approved);
  const rows = request ? inputRows(request.input) : [];

  return (
    <HvDialog
      open={!!pending}
      onClose={() => answer(false)}
      maxWidth="sm"
      role="alertdialog"
      aria-describedby={messageId}
      className={className}
    >
      <HvDialogTitle variant="warning">
        {request && titleOf(request)}
      </HvDialogTitle>
      <HvDialogContent>
        <div className={classes.content}>
          <HvTag label="Requested by an agent" color="warning" />
          <HvTypography id={messageId}>{request?.confirm}</HvTypography>
          <HvTypography component="dl" className={classes.details}>
            {/* A button's action is named like the button: the title already says it. */}
            {request?.label !== request?.actionLabel && (
              <>
                <HvTypography component="dt" variant="label">
                  Target
                </HvTypography>
                <HvTypography component="dd" className={classes.value}>
                  {request?.label}
                </HvTypography>
              </>
            )}
            <HvTypography component="dt" variant="label">
              Requested by
            </HvTypography>
            <HvTypography component="dd" className={classes.value}>
              {request?.agent}
            </HvTypography>
          </HvTypography>
          {rows.length > 0 && (
            <HvTypography
              component="section"
              aria-labelledby={inputId}
              className={classes.input}
            >
              <HvTypography id={inputId} variant="label" component="h3">
                Agent's input
              </HvTypography>
              <HvTypography component="dl" className={classes.details}>
                {rows.map(([key, value]) => (
                  <Fragment key={key}>
                    <HvTypography component="dt" variant="label">
                      {key}
                    </HvTypography>
                    <HvTypography component="dd" className={classes.value}>
                      {value}
                    </HvTypography>
                  </Fragment>
                ))}
              </HvTypography>
            </HvTypography>
          )}
        </div>
      </HvDialogContent>
      <HvDialogActions>
        <HvButton variant="negative" onClick={() => answer(true)}>
          {request?.actionLabel ?? "Confirm"}
        </HvButton>
        <HvButton
          variant="secondaryGhost"
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- the safe answer is focused first
          autoFocus
          onClick={() => answer(false)}
        >
          Cancel
        </HvButton>
      </HvDialogActions>
    </HvDialog>
  );
}
