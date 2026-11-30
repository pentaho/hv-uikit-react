import { createContext, useContext } from "react";

import type { HvAgentBridge } from "./bridge";

export interface HvAgentContextValue {
  bridge: HvAgentBridge | null;
  /** The id of the nearest enclosing node; new nodes become its children. */
  parentId: string | null;
}

/** @internal */
export const HvAgentContext = createContext<HvAgentContextValue>({
  bridge: null,
  parentId: null,
});

/** The bridge of the nearest `HvAgentProvider`, or `null` outside one. */
export const useHvAgentBridge = () => useContext(HvAgentContext).bridge;
