import {
  useCallback,
  useContext,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";

import { HvAgentContext } from "./context";
import {
  devWarn,
  getHvAgentInternals,
  type HvAgentNodeFields,
  type HvAgentNodeRecord,
} from "./internal";
import type { HvAgentNodeOptions } from "./types";

export interface HvAgentNodeHandle {
  /** The node's id, to pass to `HvAgentScope` so nodes rendered inside become its children. */
  id: string;
  /**
   * Attach to the element the node stands for. It orders siblings by their place
   * on the page, hides the node when the element leaves the page or sits in
   * `data-agent-hidden`, and applies `data-agent-confirm` marks around it.
   * A node without an element (its own or an ancestor's) can't see those marks.
   */
  ref: (element: Element | null) => void;
}

const fieldsOf = ({
  role,
  label,
  description,
  state,
  actions,
  confirm,
  hidden,
}: HvAgentNodeOptions): HvAgentNodeFields => ({
  role,
  label,
  description,
  state,
  actions,
  confirm,
  hidden,
});

/**
 * Registers a node the agent can see and, through its `actions`, operate.
 * It's removed when the component unmounts. Outside `HvAgentProvider` it does nothing.
 *
 * @example
 * const { ref } = useHvAgent({
 *   id: "role-filter",
 *   role: "filter",
 *   label: "Role",
 *   state: { value: role, options: roles },
 *   actions: {
 *     setValue: {
 *       description: "Shows only users with this role, or all with null.",
 *       input: { type: "object", properties: { value: { type: ["string", "null"], enum: [...roles, null] } }, required: ["value"] },
 *       run: ({ value }) => setRole(value),
 *     },
 *   },
 * });
 */
export function useHvAgent(options: HvAgentNodeOptions): HvAgentNodeHandle {
  const { bridge, parentId } = useContext(HvAgentContext);
  const generated = useId();
  const id = options.id ?? `node${generated.replace(/[^a-zA-Z0-9]/g, "")}`;

  const recordRef = useRef<HvAgentNodeRecord | null>(null);
  const elementRef = useRef<Element | null>(null);
  const latest = useRef(fieldsOf(options));

  // Follow every render: the registered node always has the latest label, state and actions.
  // Declared before the registering effect, so it runs first on mount too.
  useLayoutEffect(() => {
    latest.current = fieldsOf(options);
    if (bridge && recordRef.current) {
      getHvAgentInternals(bridge).update(recordRef.current, latest.current);
    }
  });

  // Register once per bridge, id and parent.
  useLayoutEffect(() => {
    if (!bridge) return undefined;
    const internals = getHvAgentInternals(bridge);
    const record: HvAgentNodeRecord = {
      ...latest.current,
      id,
      parentId,
      element: elementRef.current,
      order: 0,
    };
    const unregister = internals.register(record);
    recordRef.current = record;
    if (import.meta.env.DEV) {
      // After the commit, when the ancestors have registered and attached their elements too.
      queueMicrotask(() => {
        if (recordRef.current === record && !internals.hasElement(record)) {
          devWarn(
            `useHvAgent: node "${id}" has no element (attach the returned ref, or render it inside an HvAgentNode), so data-agent-confirm and data-agent-hidden marks around it can't apply.`,
          );
        }
      });
    }
    return () => {
      recordRef.current = null;
      unregister();
    };
  }, [bridge, id, parentId]);

  const ref = useCallback((element: Element | null) => {
    elementRef.current = element;
    if (recordRef.current) recordRef.current.element = element;
  }, []);

  return useMemo(() => ({ id, ref }), [id, ref]);
}
