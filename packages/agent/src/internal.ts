/**
 * What the package's own components need from a bridge, kept off its public
 * type: registering nodes and telling it a confirmation UI is mounted.
 * Not exported from the package.
 */
import type { HvAgentBridge } from "./bridge";
import type { HvAgentNodeOptions } from "./types";

/** A registered node, as the registry keeps it. */
export interface HvAgentNodeRecord extends Omit<HvAgentNodeOptions, "id"> {
  id: string;
  parentId: string | null;
  /** The DOM element the node stands for, when the component attached the ref. Used for marks and order only. */
  element: Element | null;
  /** Registration order, the fallback ordering when nodes have no element. */
  order: number;
}

export type HvAgentNodeFields = Omit<HvAgentNodeOptions, "id">;

export interface HvAgentBridgeInternals {
  /** Registers a node. Returns the unregister function. */
  register: (record: HvAgentNodeRecord) => () => void;
  /** Updates a registered node's fields; notifies subscribers when what an agent sees changed. */
  update: (record: HvAgentNodeRecord, fields: HvAgentNodeFields) => void;
  /** Whether the node, or one of its ancestors, has an element to resolve DOM marks from. */
  hasElement: (record: HvAgentNodeRecord) => boolean;
  /** Tells the bridge a confirmation UI is mounted. Returns the detach function. */
  attachConfirmUI: () => () => void;
}

const internals = new WeakMap<HvAgentBridge, HvAgentBridgeInternals>();

export const setHvAgentInternals = (
  bridge: HvAgentBridge,
  value: HvAgentBridgeInternals,
) => {
  internals.set(bridge, value);
};

export const getHvAgentInternals = (
  bridge: HvAgentBridge,
): HvAgentBridgeInternals => {
  const value = internals.get(bridge);
  if (!value) {
    throw new Error("Not a bridge from createHvAgentBridge.");
  }
  return value;
};

/** In development, throws; in production, logs and lets the caller recover. */
export const devError = (message: string) => {
  if (import.meta.env.DEV) throw new Error(message);
  // eslint-disable-next-line no-console
  console.error(message);
};

export const devWarn = (message: string) => {
  // eslint-disable-next-line no-console
  if (import.meta.env.DEV) console.warn(message);
};
