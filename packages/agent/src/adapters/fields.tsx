import { forwardRef, useCallback, useRef, useState } from "react";
import {
  HvButton,
  HvInput,
  HvSearchInput,
  useForkRef,
  type HvButtonProps,
  type HvInputProps,
  type HvSearchInputProps,
} from "@pentaho/uikit-react-core";

import { REDACTED, type HvAgentJsonSchema } from "../schema";
import type {
  HvAgentActions,
  HvAgentRole,
  HvAgentWrapperOptions,
} from "../types";
import { useHvAgent } from "../useHvAgent";

/** The prop every agent wrapper adds. */
export interface HvAgentWrapperProps {
  /** How the agent sees the component: `{ id, label, description, confirm, hidden }`. */
  agent?: HvAgentWrapperOptions;
}

const textOf = (node: React.ReactNode) =>
  typeof node === "string" || typeof node === "number"
    ? String(node)
    : undefined;

/** Sets an input's value the way typing does, so React and HvInput see a normal change. */
const typeInto = (input: HTMLInputElement | null, value: string) => {
  if (!input) throw new Error("The field isn't on the page.");
  const setValue = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    "value",
  )?.set;
  setValue?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
};

export interface HvAgentButtonProps
  extends HvButtonProps, HvAgentWrapperProps {}

/**
 * An `HvButton` the agent can press. Pressing clicks it, so `onClick` runs as for a person,
 * and a disabled button is refused. `agent.confirm` (or a `data-agent-confirm` mark on or
 * around it) makes a press wait for a person.
 */
export const HvAgentButton = forwardRef<HTMLButtonElement, HvAgentButtonProps>(
  function HvAgentButton(props, ref) {
    const { agent: options = {}, ...others } = props;
    const element = useRef<HTMLButtonElement>(null);
    const label =
      options.label ??
      textOf(others.children) ??
      others["aria-label"] ??
      "Button";

    const agent = useHvAgent({
      id: options.id,
      role: "button",
      label,
      hidden: options.hidden,
      state: { disabled: !!others.disabled },
      actions: {
        press: {
          label,
          description: options.description ?? `Presses "${label}".`,
          confirm: options.confirm,
          run: () => {
            if (!element.current) {
              throw new Error(`"${label}" isn't on the page.`);
            }
            element.current.click();
          },
        },
      },
    });

    const forkedRef = useForkRef(ref, useForkRef(element, agent.ref));
    return <HvButton ref={forkedRef} {...others} />;
  },
);

function useAgentField(
  props: HvInputProps<HTMLInputElement> & HvAgentWrapperProps,
  role: HvAgentRole,
) {
  const { agent: options = {}, ...others } = props;
  const element = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState(others.defaultValue ?? "");
  const value = others.value ?? typed;
  // A password's value is secret: redacted in the state, the history and the dialog.
  const secret = others.type === "password";
  const maxLength =
    others.maxCharQuantity ?? others.inputProps?.maxLength ?? undefined;
  const label =
    options.label ??
    textOf(others.label) ??
    others["aria-label"] ??
    others.placeholder ??
    "Field";

  const { onChange } = others;
  const handleChange = useCallback<NonNullable<typeof onChange>>(
    (event, newValue) => {
      setTyped(newValue);
      onChange?.(event, newValue);
    },
    [onChange],
  );

  const valueSchema: HvAgentJsonSchema = {
    type: "string",
    ...(maxLength != null && { maxLength }),
    ...(secret && { writeOnly: true }),
  };

  // A read-only field takes no agent input, as it takes none from a person.
  const actions: HvAgentActions = others.readOnly
    ? {}
    : {
        setValue: {
          label: `Type in ${label}`,
          description: `Replaces the text in "${label}", as if typed.`,
          input: {
            type: "object",
            properties: { value: valueSchema },
            required: ["value"],
            additionalProperties: false,
          },
          confirm: options.confirm,
          run: ({ value: newValue }: { value: string }) => {
            typeInto(element.current, newValue);
          },
        },
        clear: {
          label: `Clear ${label}`,
          description: `Empties "${label}".`,
          confirm: options.confirm,
          run: () => typeInto(element.current, ""),
        },
      };

  const agent = useHvAgent({
    id: options.id,
    role,
    label,
    ...(options.description && { description: options.description }),
    hidden: options.hidden,
    state: {
      value: secret && value ? REDACTED : String(value),
      ...(others.disabled && { disabled: true }),
      ...(others.readOnly && { readOnly: true }),
      ...(others.required && { required: true }),
      ...(maxLength != null && { maxLength }),
      ...(others.placeholder && { placeholder: others.placeholder }),
    },
    actions,
  });

  return { others: { ...others, onChange: handleChange }, element, agent };
}

export interface HvAgentInputProps
  extends HvInputProps<HTMLInputElement>, HvAgentWrapperProps {}

/**
 * An `HvInput` the agent can read and type into (`setValue`, `clear`; none when `readOnly`).
 * A password's value is secret: `"[redacted]"` in the state, the history and the dialog.
 */
export const HvAgentInput = forwardRef<HTMLInputElement, HvAgentInputProps>(
  function HvAgentInput(props, ref) {
    const { others, element, agent } = useAgentField(props, "form-field");
    const forkedRef = useForkRef(ref, useForkRef(element, agent.ref));
    return <HvInput ref={forkedRef} {...others} />;
  },
);

export interface HvAgentSearchInputProps
  extends HvSearchInputProps, HvAgentWrapperProps {}

/** An `HvSearchInput` the agent can read and type into (`setValue`, `clear`; none when `readOnly`). */
export const HvAgentSearchInput = forwardRef<
  HTMLInputElement,
  HvAgentSearchInputProps
>(function HvAgentSearchInput(props, ref) {
  const { others, element, agent } = useAgentField(props, "search");
  const forkedRef = useForkRef(ref, useForkRef(element, agent.ref));
  return <HvSearchInput ref={forkedRef} {...others} />;
});
