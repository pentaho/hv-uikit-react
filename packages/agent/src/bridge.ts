import {
  devError,
  setHvAgentInternals,
  type HvAgentNodeFields,
  type HvAgentNodeRecord,
} from "./internal";
import {
  checkHvAgentSchema,
  isEmptyInput,
  rebuildHvAgentInput,
  redactHvAgentInput,
  validateHvAgentInput,
} from "./schema";
import {
  HvAgentActionError,
  type HvAgentActInput,
  type HvAgentActionDefinition,
  type HvAgentActResult,
  type HvAgentError,
  type HvAgentErrorCode,
  type HvAgentHistoryEntry,
  type HvAgentJson,
  type HvAgentPendingConfirmation,
  type HvAgentQuery,
  type HvAgentRequest,
  type HvAgentSnapshotNode,
} from "./types";

/** Decides whether a request may run. Return `false` to refuse it. */
export type HvAgentAllow = (
  request: HvAgentRequest,
) => boolean | Promise<boolean>;

/** Asks a person to approve a request. Resolve `true` to run it. */
export type HvAgentConfirm = (request: HvAgentRequest) => Promise<boolean>;

export interface HvAgentBridgeOptions {
  /**
   * Runs for every `act`, before any confirmation. Return `false` to refuse.
   * Without it, every registered action is allowed (confirm-gated ones still wait for a person).
   */
  allow?: HvAgentAllow;
  /**
   * Asks the person to approve an action that needs one. Defaults to the UI Kit dialog
   * rendered by `HvAgentProvider`. Without either, such actions are refused as `cancelled`.
   */
  confirm?: HvAgentConfirm;
  /**
   * How long each step may take, in ms: `allow`, `confirm` and `run` each get this long.
   * Defaults to 5 minutes. `Infinity` waits forever.
   */
  timeout?: number;
  /** How many history entries to keep. Defaults to 200; `0` keeps none. */
  maxHistory?: number;
}

export interface HvAgentActOptions {
  /** Who is asking, recorded in the history. Defaults to "agent". */
  agent?: string;
  /** A second `allow`, checked after the bridge's own (used by `registerHvAgentTools`). */
  allow?: HvAgentAllow;
}

export interface HvAgentBridge {
  /** The tree of visible nodes, following React nesting. */
  snapshot: () => HvAgentSnapshotNode[];
  /** Visible nodes that match every given field, flat, each with its `path`. */
  query: (query?: HvAgentQuery) => HvAgentSnapshotNode[];
  /**
   * Runs one action on the node with that id. Never throws: failures come back as
   * `{ ok: false, error }`. Resolves once React has committed what `run` changed.
   */
  act: (
    input: HvAgentActInput,
    options?: HvAgentActOptions,
  ) => Promise<HvAgentActResult>;
  /** Every `act` so far (newest last): who asked, what, and the outcome. Secret input is redacted. */
  history: () => HvAgentHistoryEntry[];
  clearHistory: () => void;
  /**
   * Called when nodes mount, unmount or change what an agent sees (label, state, actions),
   * on history changes and on pending-confirmation changes. Returns an unsubscribe function.
   */
  subscribe: (listener: () => void) => () => void;
  /** The confirmation waiting for a person, if any. */
  getPendingConfirmation: () => HvAgentPendingConfirmation | null;
}

const DEFAULT_TIMEOUT = 5 * 60 * 1000;
const DEFAULT_MAX_HISTORY = 200;
/** Macrotasks to wait after `run`, so React commits the update and the effects it triggers. */
const SETTLE_TICKS = 3;

const toJson = (value: unknown): HvAgentJson | undefined => {
  if (value === undefined) return undefined;
  try {
    return JSON.parse(JSON.stringify(value)) as HvAgentJson;
  } catch {
    return String(value);
  }
};

const messageOf = (thrown: unknown) =>
  thrown instanceof Error ? thrown.message : String(thrown);

class Refusal {
  readonly error: HvAgentError;

  constructor(error: HvAgentError) {
    this.error = error;
  }
}

const refuse = (code: HvAgentErrorCode, message: string, details?: string[]) =>
  new Refusal({ code, message, ...(details && { details }) });

const TIMEOUT = Symbol("timeout");

/** Waits for `promise`, or `TIMEOUT` once `ms` passes (calling `onTimeout`). */
async function race<T>(
  promise: Promise<T>,
  ms: number,
  onTimeout?: () => void,
): Promise<T | typeof TIMEOUT> {
  if (!Number.isFinite(ms)) return promise;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<typeof TIMEOUT>((resolve) => {
    timer = setTimeout(
      () => {
        onTimeout?.();
        resolve(TIMEOUT);
      },
      Math.max(0, ms),
    );
  });
  try {
    return await Promise.race([promise, expired]);
  } finally {
    clearTimeout(timer);
  }
}

/** Lets React commit what `run` changed: state updates outside React events commit in a later task. */
const settle = async () => {
  for (let tick = 0; tick < SETTLE_TICKS; tick += 1) {
    // One task after another, on purpose: each lets React run what the last one scheduled.
    // oxlint-disable-next-line no-await-in-loop
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0);
    });
  }
};

const seconds = (ms: number) => `${Math.round(ms / 1000)}s`;

/**
 * Creates the bridge an agent talks to: a registry of the nodes components
 * register with `useHvAgent`, and `snapshot`, `query` and `act` over them.
 *
 * An agent can only call actions that components registered, on nodes it
 * names by id. Actions marked `confirm` (on the action, on the node or one
 * around it, or by a `data-agent-confirm` element) wait for a person.
 *
 * @example
 * const bridge = createHvAgentBridge({
 *   allow: (request) => request.role !== "dialog",
 * });
 */
export function createHvAgentBridge(
  options: HvAgentBridgeOptions = {},
): HvAgentBridge {
  const { allow, confirm, timeout = DEFAULT_TIMEOUT } = options;
  const maxHistory = Number.isNaN(options.maxHistory ?? Number.NaN)
    ? DEFAULT_MAX_HISTORY
    : Math.max(0, Math.floor(options.maxHistory!));

  /** Per id, the nodes registered with it; the last one is the live one. */
  const stacks = new Map<string, HvAgentNodeRecord[]>();
  const signatures = new WeakMap<HvAgentNodeRecord, string>();
  const listeners = new Set<() => void>();
  let entries: HvAgentHistoryEntry[] = [];
  let seq = 0;
  let order = 0;
  let pending: HvAgentPendingConfirmation | null = null;
  let confirmUIs = 0;
  let confirming = 0;
  let running = 0;
  let queue: Promise<unknown> = Promise.resolve();

  const notify = () => listeners.forEach((listener) => listener());

  const live = (id: string | null) =>
    id == null ? undefined : stacks.get(id)?.at(-1);

  /** The node and its ancestors, nearest first. Stops at a cycle. */
  const lineage = (record: HvAgentNodeRecord) => {
    const chain = [record];
    const seen = new Set([record.id]);
    let parent = live(record.parentId);
    while (parent && !seen.has(parent.id)) {
      chain.push(parent);
      seen.add(parent.id);
      parent = live(parent.parentId);
    }
    return chain;
  };

  const elementOf = (record: HvAgentNodeRecord) =>
    lineage(record).find((item) => item.element)?.element ?? null;

  const isVisible = (record: HvAgentNodeRecord) =>
    lineage(record).every(
      ({ hidden, element }) =>
        !hidden &&
        !(
          element &&
          (!element.isConnected || element.closest("[data-agent-hidden]"))
        ),
    );

  /** The sentences a person must approve before `action` runs on `record`. */
  const confirmOf = (
    record: HvAgentNodeRecord,
    action: HvAgentActionDefinition,
  ) => {
    const owner = lineage(record).find((item) => item.confirm);
    const marked = elementOf(record)?.closest("[data-agent-confirm]");
    const sentences = [
      action.confirm === true ? action.description : action.confirm,
      owner &&
        (typeof owner.confirm === "string"
          ? owner.confirm
          : `Changes to "${owner.label}" need a person's approval.`),
      marked &&
        (marked.getAttribute("data-agent-confirm") ||
          `Changes to "${record.label}" need a person's approval.`),
    ].filter((sentence): sentence is string => !!sentence);
    return sentences.length ? [...new Set(sentences)].join(" ") : undefined;
  };

  const compare = (a: HvAgentNodeRecord, b: HvAgentNodeRecord) => {
    if (a.element && b.element && a.element !== b.element) {
      const position = a.element.compareDocumentPosition(b.element);
      // eslint-disable-next-line no-bitwise
      if (position & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
      // eslint-disable-next-line no-bitwise
      if (position & Node.DOCUMENT_POSITION_PRECEDING) return 1;
    }
    return a.order - b.order;
  };

  const summarize = (record: HvAgentNodeRecord): HvAgentSnapshotNode => ({
    id: record.id,
    role: record.role,
    label: record.label,
    ...(record.description && { description: record.description }),
    state: (toJson(record.state ?? {}) ?? {}) as HvAgentSnapshotNode["state"],
    actions: Object.entries(record.actions ?? {}).map(([name, action]) => {
      const sentence = confirmOf(record, action);
      return {
        name,
        ...(action.label && { label: action.label }),
        description: action.description,
        ...(action.input && { input: action.input }),
        ...(sentence && { confirm: sentence }),
      };
    }),
  });

  const visibleNodes = () =>
    [...stacks.values()]
      .map((stack) => stack.at(-1)!)
      .filter(isVisible)
      .sort(compare);

  const snapshot = () => {
    const visible = visibleNodes();
    const ids = new Set(visible.map((record) => record.id));
    const byParent = new Map<string | null, HvAgentNodeRecord[]>();
    for (const record of visible) {
      const parentId =
        record.parentId && ids.has(record.parentId) ? record.parentId : null;
      byParent.set(parentId, [...(byParent.get(parentId) ?? []), record]);
    }
    const built = new Set<string>();
    const build = (parentId: string | null): HvAgentSnapshotNode[] =>
      (byParent.get(parentId) ?? [])
        .filter((record) => !built.has(record.id))
        .map((record) => {
          built.add(record.id);
          const children = build(record.id);
          return {
            ...summarize(record),
            ...(children.length > 0 && { children }),
          };
        });
    return build(null);
  };

  const query = ({ role, label, id }: HvAgentQuery = {}) => {
    const needle = label?.toLowerCase();
    return visibleNodes()
      .filter(
        (record) =>
          (id == null || record.id === id) &&
          (role == null || record.role === role) &&
          (needle == null || record.label.toLowerCase().includes(needle)),
      )
      .map((record) => ({
        ...summarize(record),
        path: lineage(record)
          .slice(1)
          .toReversed()
          .map((item) => item.label),
      }));
  };

  const describe = (record: HvAgentNodeRecord) =>
    `${record.id} (${record.role}: ${record.label})`;

  /** The visible node with this id. Labels aren't ids: they can change and repeat. */
  const resolveNode = (id: string) => {
    const record = live(id);
    if (record && isVisible(record)) return record;
    const visible = visibleNodes();
    const named = visible.filter(
      (item) => item.label.toLowerCase() === id.toLowerCase(),
    );
    const hint =
      named.length > 0
        ? ` "${id}" is a label; use the node's id (${named.map((item) => item.id).join(", ")}).`
        : " Call ui_snapshot or ui_query to see what's there.";
    throw refuse(
      "unknown_node",
      `No node with id "${id}" on the screen.${hint}`,
      visible.slice(0, 30).map(describe),
    );
  };

  const actionOf = (record: HvAgentNodeRecord, name: string) => {
    const actions = record.actions ?? {};
    if (!Object.hasOwn(actions, name)) {
      const names = Object.keys(actions);
      throw refuse(
        "unknown_action",
        `${describe(record)} has no action "${name}". It takes: ${names.join(", ") || "nothing"}.`,
        names,
      );
    }
    return actions[name];
  };

  const checkEnabled = (record: HvAgentNodeRecord) => {
    if (record.state?.disabled === true) {
      throw refuse("disabled", `${describe(record)} is disabled right now.`);
    }
  };

  /** Validates the agent's input and rebuilds it from what the schema declares. */
  const inputFor = (
    action: HvAgentActionDefinition,
    name: string,
    raw: unknown,
  ) => {
    if (!action.input) {
      if (!isEmptyInput(raw)) {
        throw refuse(
          "invalid_input",
          `${name} takes no input. Leave input out, or pass {}.`,
        );
      }
      return undefined;
    }
    const schemaProblems = checkHvAgentSchema(action.input);
    if (schemaProblems.length > 0) {
      throw refuse(
        "failed",
        `${name} can't run: the app's input schema is invalid.`,
        schemaProblems,
      );
    }
    const input =
      raw === undefined && action.input.type === "object" ? {} : raw;
    const problems = validateHvAgentInput(action.input, input);
    if (problems.length > 0) {
      throw refuse(
        "invalid_input",
        `Invalid input for ${name}: ${problems.join("; ")}.`,
        problems,
      );
    }
    return rebuildHvAgentInput(action.input, input);
  };

  const redact = (action: HvAgentActionDefinition, input: unknown) =>
    redactHvAgentInput(action.input, input, action.secret);

  /** Asks `allow` or `confirm`, refusing with `code` on no, on error, and on timeout. */
  const ask = async (
    question: () => boolean | Promise<boolean>,
    controller: AbortController,
    code: "denied" | "cancelled",
    refusedMessage: string,
  ) => {
    let answer: boolean | typeof TIMEOUT;
    try {
      answer = await race(Promise.resolve().then(question), timeout, () =>
        controller.abort(),
      );
    } catch (thrown) {
      throw refuse(code, `${refusedMessage} (${messageOf(thrown)})`);
    }
    if (answer === TIMEOUT) {
      throw refuse(
        "cancelled",
        `No answer within ${seconds(timeout)}, so it didn't run.`,
      );
    }
    if (!answer) throw refuse(code, refusedMessage);
  };

  const defaultConfirm: HvAgentConfirm = (request) => {
    if (confirmUIs === 0) {
      return Promise.reject(
        new Error(
          `Needs a person: "${request.confirm}". Ask them to do it themselves`,
        ),
      );
    }
    return new Promise<boolean>((resolve) => {
      const answer = (approved: boolean) => {
        if (pending?.request !== request) return;
        pending = null;
        notify();
        resolve(approved);
      };
      pending = { request, resolve: answer };
      request.signal.addEventListener("abort", () => answer(false), {
        once: true,
      });
      notify();
    });
  };

  /** Starts a history entry; `finish` records the outcome and returns the result. */
  const begin = (
    { id, action }: HvAgentActInput,
    agent: string,
    started = Date.now(),
  ) => {
    const entry: HvAgentHistoryEntry = {
      seq: ++seq,
      at: new Date(started).toISOString(),
      agent,
      id: String(id),
      action: String(action),
      outcome: "ok",
      durationMs: 0,
    };
    const finish = (result: HvAgentActResult) => {
      entry.durationMs = Date.now() - started;
      if (!result.ok) {
        entry.outcome = result.error.code;
        entry.message = result.error.message;
      }
      entries = maxHistory === 0 ? [] : [...entries, entry].slice(-maxHistory);
      notify();
      return result;
    };
    const fail = (error: HvAgentError) =>
      finish({ ok: false, id: entry.id, action: entry.action, error });
    return { entry, finish, fail };
  };

  const errorOf = (thrown: unknown): HvAgentError => {
    if (thrown instanceof Refusal) return thrown.error;
    if (thrown instanceof HvAgentActionError) {
      return {
        code: thrown.code,
        message: thrown.message,
        ...(thrown.details && { details: thrown.details }),
      };
    }
    return { code: "failed", message: messageOf(thrown) };
  };

  const runAct = async (
    actInput: HvAgentActInput,
    { agent = "agent", allow: extraAllow }: HvAgentActOptions,
  ): Promise<HvAgentActResult> => {
    const { id, action: name, input: raw } = actInput;
    const { entry, finish, fail } = begin(actInput, agent);

    try {
      if (typeof id !== "string" || typeof name !== "string") {
        throw refuse("invalid_input", "act needs a string id and action.");
      }
      const record = resolveNode(id);
      Object.assign(entry, { label: record.label, role: record.role });
      const action = actionOf(record, name);
      if (raw !== undefined) entry.input = toJson(redact(action, raw));
      checkEnabled(record);
      const input = inputFor(action, name, raw);
      const shown = redact(action, input);
      if (input !== undefined) entry.input = toJson(shown);

      const sentence = confirmOf(record, action);
      if (sentence) entry.confirm = sentence;
      const controller = new AbortController();
      const request: HvAgentRequest = {
        id: record.id,
        role: record.role,
        label: record.label,
        action: name,
        actionLabel: action.label ?? name,
        description: action.description,
        input: shown,
        ...(sentence && { confirm: sentence }),
        agent,
        signal: controller.signal,
      };

      // The bridge's allow first, then the transport's (WebMCP's), one after the other.
      const denied = `Not allowed: ${name} on ${describe(record)}.`;
      if (allow) {
        await ask(() => allow(request), controller, "denied", denied);
      }
      if (extraAllow) {
        await ask(() => extraAllow(request), controller, "denied", denied);
      }

      if (sentence) {
        confirming += 1;
        try {
          await ask(
            () => (confirm ?? defaultConfirm)(request),
            controller,
            "cancelled",
            `The person didn't approve "${sentence}".`,
          );
        } finally {
          confirming -= 1;
        }
      }

      // The screen may have moved on while we waited: check the node again, and run
      // the action as it is now, only if it's still what was allowed and approved.
      const now = live(record.id);
      if (!now || !isVisible(now)) {
        throw refuse(
          "unknown_node",
          `${describe(record)} left the screen while the request waited, so it didn't run.`,
        );
      }
      if (now !== record) {
        throw refuse(
          "cancelled",
          `${describe(record)} was replaced while the request waited, so it didn't run. Ask again.`,
        );
      }
      const current = actionOf(now, name);
      checkEnabled(now);
      if (confirmOf(now, current) !== sentence) {
        throw refuse(
          "cancelled",
          `What ${name} needs approval for changed while the request waited, so it didn't run. Ask again.`,
        );
      }
      const runInput = inputFor(current, name, raw);

      let result: unknown;
      try {
        let pendingRun: Promise<unknown>;
        running += 1;
        try {
          pendingRun = Promise.resolve(current.run(runInput));
        } finally {
          running -= 1;
        }
        result = await race(pendingRun, timeout);
      } finally {
        await settle();
      }
      if (result === TIMEOUT) {
        throw refuse(
          "timeout",
          `${name} didn't finish within ${seconds(timeout)}. It may have partly run: check with ui_snapshot.`,
        );
      }

      return finish({
        ok: true,
        id: record.id,
        action: name,
        ...(result !== undefined && { result: toJson(result) }),
      });
    } catch (thrown) {
      return fail(errorOf(thrown));
    }
  };

  const register = (record: HvAgentNodeRecord) => {
    if (record.parentId === record.id) {
      devError(`useHvAgent: node "${record.id}" can't be its own parent.`);
      return () => {};
    }
    const stack = stacks.get(record.id) ?? [];
    if (stack.length > 0 && !stack.includes(record)) {
      const message = `useHvAgent: id "${record.id}" is registered twice. Give each node its own id.`;
      if (import.meta.env.DEV) throw new Error(message);
      // eslint-disable-next-line no-console
      console.warn(`${message} The newest one is used until it unmounts.`);
    }
    checkSchemas(record);
    record.order = ++order;
    stack.push(record);
    stacks.set(record.id, stack);
    signatures.set(record, signatureOf(record));
    notify();
    return () => {
      const current = stacks.get(record.id);
      const index = current?.indexOf(record) ?? -1;
      if (!current || index < 0) return;
      current.splice(index, 1);
      if (current.length === 0) stacks.delete(record.id);
      notify();
    };
  };

  /** In development, an invalid action schema is an error at registration. */
  const checkSchemas = (record: HvAgentNodeRecord) => {
    if (!import.meta.env.DEV) return;
    for (const [name, action] of Object.entries(record.actions ?? {})) {
      if (!action.input) continue;
      const problems = checkHvAgentSchema(action.input);
      if (problems.length > 0) {
        devError(
          `useHvAgent: the input schema of "${record.id}".${name} is invalid: ${problems.join("; ")}.`,
        );
      }
    }
  };

  /** What an agent sees of a node, to notify only when it changes. */
  const signatureOf = (record: HvAgentNodeRecord) => {
    try {
      return JSON.stringify([
        record.role,
        record.label,
        record.description,
        record.state,
        record.hidden,
        record.confirm,
        Object.entries(record.actions ?? {}).map(([name, action]) => [
          name,
          action.label,
          action.description,
          action.input,
          action.confirm,
        ]),
      ]);
    } catch {
      return String(Math.random());
    }
  };

  const update = (record: HvAgentNodeRecord, fields: HvAgentNodeFields) => {
    Object.assign(record, fields);
    const signature = signatureOf(record);
    if (signatures.get(record) === signature) return;
    checkSchemas(record);
    signatures.set(record, signature);
    if (stacks.get(record.id)?.includes(record)) notify();
  };

  const busy = (input: HvAgentActInput, agent: string, message: string) =>
    Promise.resolve(begin(input, agent).fail({ code: "busy", message }));

  const bridge: HvAgentBridge = {
    snapshot,
    query,
    act: (input, actOptions = {}) => {
      const agent = actOptions.agent ?? "agent";
      if (running > 0) {
        return busy(
          input,
          agent,
          "act was called from inside an action's run. An action can't start another act; return what it did instead.",
        );
      }
      if (confirming > 0) {
        return busy(
          input,
          agent,
          "Another request is waiting for the person to approve it. Try again once they answer.",
        );
      }
      // One act at a time, so a confirmation never races another step.
      const result = queue.then(() => runAct(input, actOptions));
      queue = result.catch(() => undefined);
      return result;
    },
    history: () => [...entries],
    clearHistory: () => {
      entries = [];
      notify();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getPendingConfirmation: () => pending,
  };

  setHvAgentInternals(bridge, {
    register,
    update,
    hasElement: (record) => !!elementOf(record),
    attachConfirmUI: () => {
      confirmUIs += 1;
      return () => {
        confirmUIs -= 1;
      };
    },
  });

  return bridge;
}
