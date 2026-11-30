import type { HvAgentJsonSchema } from "./schema";

/** A JSON value: what a node's state and an action's result must be. */
export type HvAgentJson =
  | string
  | number
  | boolean
  | null
  | HvAgentJson[]
  | { [key: string]: HvAgentJson | undefined };

/** Roles the built-in adapters use. Any other string is allowed too. */
export type HvAgentRole =
  | "region"
  | "table"
  | "button"
  | "dialog"
  | "filter"
  | "form-field"
  | "search"
  | (string & {});

/** One action a node offers to an agent. */
export interface HvAgentActionDefinition<Input = any> {
  /** Short human name, shown in the confirmation dialog ("Deactivate 2 users"). Defaults to the action's key. */
  label?: string;
  /** What the action does, in words an agent and a person can read. */
  description: string;
  /**
   * JSON Schema for the action's input. Input is validated before `allow`, `confirm` and `run`,
   * and `run` gets a copy rebuilt from the declared properties only.
   * Without it, the action takes no input: only `undefined` or `{}`.
   */
  input?: HvAgentJsonSchema;
  /**
   * Marks the action as needing a person: it doesn't run until they approve it.
   * A string is the sentence shown to them (and to the agent in the snapshot).
   */
  confirm?: boolean | string;
  /**
   * Top-level input properties whose values are secret: redacted in the history, in
   * `allow` and `confirm` requests, and in the dialog. Schema properties with
   * `writeOnly: true` or `secret: true` are secret too.
   */
  secret?: readonly string[];
  /** Runs the action. Its return value (JSON) is the act's result. */
  run: (input: Input) => unknown;
}

export type HvAgentActions = Record<string, HvAgentActionDefinition>;

/** What a component registers with `useHvAgent`. */
export interface HvAgentNodeOptions {
  /** Stable id the agent uses in `act`. Defaults to a generated one; set it for anything an agent should call. */
  id?: string;
  /** What kind of thing it is: "table", "button", "dialog", "filter", "form-field"... Not an ARIA role. */
  role: HvAgentRole;
  /** The human label, like the one a screen reader announces. */
  label: string;
  /** Optional longer text about the node. */
  description?: string;
  /** Serializable snapshot of the node's state: value, selection, rows summary, disabled, open... */
  state?: Record<string, HvAgentJson | undefined>;
  /** The actions an agent can call. Nothing else is callable. */
  actions?: HvAgentActions;
  /**
   * Every action of this node and the nodes inside it needs a person. A string is the
   * sentence they see. Same as a `data-agent-confirm` mark around the node's element.
   */
  confirm?: boolean | string;
  /**
   * Leaves the node (and the nodes inside it) out of `snapshot` and `query`, and refuses `act`
   * on it. Same as a `data-agent-hidden` mark around the node's element.
   */
  hidden?: boolean;
}

/** Options the wrappers (`HvAgentButton`, `HvAgentInput`, `HvAgentSearchInput`) take as their `agent` prop. */
export interface HvAgentWrapperOptions {
  /** The node id the agent uses. */
  id?: string;
  /** The node label. Defaults to the component's visible label. */
  label?: string;
  /** What the node does, for the agent. */
  description?: string;
  /** Its actions need a person: `true` or the sentence they see. */
  confirm?: boolean | string;
  /** Leaves the node out of what the agent sees. */
  hidden?: boolean;
}

export interface HvAgentActionSummary {
  name: string;
  label?: string;
  description: string;
  input?: HvAgentJsonSchema;
  /** Present when a person must approve the action. The sentence they will see. */
  confirm?: string;
}

/** One node in `snapshot()` and `query()`. */
export interface HvAgentSnapshotNode {
  id: string;
  role: string;
  label: string;
  description?: string;
  state: Record<string, HvAgentJson | undefined>;
  actions: HvAgentActionSummary[];
  /** Labels of the ancestors, outermost first (query results only). */
  path?: string[];
  children?: HvAgentSnapshotNode[];
}

export interface HvAgentQuery {
  /** Exact role match. */
  role?: string;
  /** Case-insensitive substring of the label. */
  label?: string;
  /** Exact id match. */
  id?: string;
}

export interface HvAgentActInput {
  /** The node's id, from `snapshot` or `query`. Labels aren't accepted. */
  id: string;
  action: string;
  input?: unknown;
}

/** What `allow` and `confirm` receive. */
export interface HvAgentRequest {
  id: string;
  role: string;
  label: string;
  action: string;
  /** The action's label, or its name when it has none. */
  actionLabel: string;
  description: string;
  /** The validated input, with secret values replaced by `"[redacted]"`. */
  input: unknown;
  /** The sentence a person must approve, when the action, the node or a DOM mark requires one. */
  confirm?: string;
  /** Who asked: "webmcp", "app-shell-assistant"... */
  agent: string;
  /** Aborts when the request stops waiting (timeout). Close any open prompt. */
  signal: AbortSignal;
}

export type HvAgentErrorCode =
  | "unknown_node"
  | "unknown_action"
  | "invalid_input"
  | "ambiguous"
  | "disabled"
  | "denied"
  | "cancelled"
  | "busy"
  | "timeout"
  | "failed";

export interface HvAgentError {
  code: HvAgentErrorCode;
  message: string;
  /** For `invalid_input`: one line per problem. For `unknown_*` and `ambiguous`: what exists. */
  details?: string[];
}

export type HvAgentActResult =
  | {
      ok: true;
      id: string;
      action: string;
      result?: HvAgentJson;
    }
  | {
      ok: false;
      id: string;
      action: string;
      error: HvAgentError;
    };

export interface HvAgentHistoryEntry {
  seq: number;
  /** ISO timestamp of the request. */
  at: string;
  agent: string;
  id: string;
  label?: string;
  role?: string;
  action: string;
  /** The input, with secret values replaced by `"[redacted]"`. */
  input?: unknown;
  confirm?: string;
  /** "ok" or the error code. */
  outcome: "ok" | HvAgentErrorCode;
  message?: string;
  durationMs: number;
}

/** A confirmation waiting for a person, shown by `HvAgentConfirmDialog`. */
export interface HvAgentPendingConfirmation {
  request: HvAgentRequest;
  resolve: (approved: boolean) => void;
}

/**
 * Throw it from an action's `run` to fail with a specific code (`ambiguous`,
 * `invalid_input`, `disabled`...) instead of `failed`.
 */
export class HvAgentActionError extends Error {
  readonly code: HvAgentErrorCode;

  readonly details?: string[];

  constructor(code: HvAgentErrorCode, message: string, details?: string[]) {
    super(message);
    this.name = "HvAgentActionError";
    this.code = code;
    if (details) this.details = details;
  }
}
