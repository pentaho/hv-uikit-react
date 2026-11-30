import { useMemo } from "react";

import type { HvAgentBridge } from "./bridge";
import { HvAgentContext } from "./context";
import { HvAgentConfirmDialog } from "./HvAgentConfirmDialog";

export interface HvAgentProviderProps {
  /** The bridge, from `createHvAgentBridge`. Create it once, outside render. */
  bridge: HvAgentBridge;
  /**
   * Renders `HvAgentConfirmDialog`, the default confirmation for actions that
   * need a person. Set `false` when the bridge has its own `confirm`, or you render the dialog elsewhere.
   */
  confirmDialog?: boolean;
  children?: React.ReactNode;
}

/** Gives the components inside a bridge to register their nodes with. Put it inside `HvProvider`. */
export function HvAgentProvider({
  bridge,
  confirmDialog = true,
  children,
}: HvAgentProviderProps) {
  const value = useMemo(() => ({ bridge, parentId: null }), [bridge]);
  return (
    <HvAgentContext.Provider value={value}>
      {children}
      {confirmDialog && <HvAgentConfirmDialog />}
    </HvAgentContext.Provider>
  );
}
