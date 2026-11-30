import { useContext, useMemo } from "react";
import {
  createClasses,
  type PolymorphicComponentRef,
} from "@pentaho/uikit-react-core";

import { HvAgentContext } from "./context";
import type { HvAgentNodeOptions } from "./types";
import { useHvAgent } from "./useHvAgent";

export interface HvAgentScopeProps {
  /** The id of the node that nodes rendered inside belong to. */
  id: string;
  children?: React.ReactNode;
}

/** Makes the nodes registered inside it children of node `id` in the snapshot. */
export function HvAgentScope({ id, children }: HvAgentScopeProps) {
  const { bridge } = useContext(HvAgentContext);
  const value = useMemo(() => ({ bridge, parentId: id }), [bridge, id]);
  return (
    <HvAgentContext.Provider value={value}>{children}</HvAgentContext.Provider>
  );
}

const { useClasses } = createClasses("HvAgentNode", {
  // The default wrapper only gives the node an element for marks and order; it takes no space.
  root: { display: "contents" },
});

export type HvAgentNodeProps<C extends React.ElementType = "div"> = Omit<
  PolymorphicComponentRef<
    C,
    {
      /** The node: `{ id, role, label, description?, state?, actions?, confirm?, hidden? }`, as `useHvAgent` takes. */
      agent: HvAgentNodeOptions;
      className?: string;
    }
  >,
  "ref"
>;

/**
 * Registers a node and makes everything registered inside it its children.
 * Renders `component` (a `display: contents` div by default, so layout is
 * unchanged) as the node's element; other props go to it.
 *
 * @example
 * <HvAgentNode agent={{ id: "users", role: "region", label: "Users", confirm: "Changes users" }}>
 *   <UsersTable />
 * </HvAgentNode>
 */
export function HvAgentNode<C extends React.ElementType = "div">(
  props: HvAgentNodeProps<C>,
) {
  const { agent, component, className, children, ...others } = props;
  const { classes, cx } = useClasses();
  const { id, ref } = useHvAgent(agent);
  const Component: React.ElementType = component ?? "div";
  return (
    <Component
      ref={ref}
      className={cx(!component && classes.root, className)}
      {...others}
    >
      <HvAgentScope id={id}>{children}</HvAgentScope>
    </Component>
  );
}
