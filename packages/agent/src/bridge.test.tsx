import { StrictMode, useState } from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HvProvider } from "@pentaho/uikit-react-core";

import {
  createHvAgentBridge,
  type HvAgentBridge,
  type HvAgentBridgeOptions,
} from "./bridge";
import { HvAgentProvider } from "./HvAgentProvider";
import { HvAgentNode } from "./HvAgentScope";
import { getHvAgentInternals, type HvAgentNodeRecord } from "./internal";
import type { HvAgentNodeOptions } from "./types";
import { useHvAgent } from "./useHvAgent";

afterEach(() => {
  vi.restoreAllMocks();
});

function Counter({ confirm }: { confirm?: boolean | string }) {
  const [count, setCount] = useState(0);
  const { ref } = useHvAgent({
    id: "counter",
    role: "form-field",
    label: "Count",
    state: { value: count },
    actions: {
      add: {
        label: "Add",
        description: "Adds n to the count.",
        input: {
          type: "object",
          properties: { n: { type: "integer", minimum: 1 } },
          required: ["n"],
          additionalProperties: false,
        },
        confirm,
        run: ({ n }: { n: number }) => {
          setCount((value) => value + n);
          return { added: n };
        },
      },
      explode: {
        description: "Always fails.",
        run: () => {
          throw new Error("Boom");
        },
      },
    },
  });
  return <output ref={ref}>{count}</output>;
}

function Screen({
  showCounter = true,
  confirm,
}: {
  showCounter?: boolean;
  confirm?: boolean | string;
}) {
  return (
    <HvAgentNode
      agent={{
        id: "screen",
        role: "region",
        label: "Screen",
        state: { title: "Demo" },
      }}
    >
      {showCounter && <Counter confirm={confirm} />}
      <HvAgentNode
        agent={{ id: "danger", role: "region", label: "Danger zone" }}
        data-agent-confirm="Touches the danger zone"
      >
        <HvAgentNode
          agent={{
            id: "reset",
            role: "button",
            label: "Reset",
            actions: {
              press: { description: "Resets things.", run: () => "reset" },
            },
          }}
        />
      </HvAgentNode>
      <HvAgentNode
        agent={{ id: "secret", role: "region", label: "Secret" }}
        data-agent-hidden
      >
        <HvAgentNode agent={{ id: "inner", role: "button", label: "Inner" }} />
      </HvAgentNode>
      <HvAgentNode
        agent={{
          id: "off",
          role: "button",
          label: "Off",
          state: { disabled: true },
          actions: {
            press: { description: "Never runs.", run: () => "ran" },
          },
        }}
      />
    </HvAgentNode>
  );
}

const wrap = (
  bridge: HvAgentBridge,
  ui: React.ReactNode,
  confirmDialog = false,
) => (
  <HvProvider>
    <HvAgentProvider bridge={bridge} confirmDialog={confirmDialog}>
      {ui}
    </HvAgentProvider>
  </HvProvider>
);

const setup = (
  options: HvAgentBridgeOptions = {},
  props: Parameters<typeof Screen>[0] = {},
  confirmDialog = false,
) => {
  const bridge = createHvAgentBridge(options);
  const view = render(wrap(bridge, <Screen {...props} />, confirmDialog));
  const rerender = (next: Parameters<typeof Screen>[0]) =>
    view.rerender(wrap(bridge, <Screen {...next} />, confirmDialog));
  return { bridge, rerender, view };
};

/** A node registered straight on the bridge, without React. */
const rawNode = (
  bridge: HvAgentBridge,
  node: Partial<HvAgentNodeRecord> & { id: string },
) => {
  const record: HvAgentNodeRecord = {
    role: "button",
    label: node.id,
    parentId: null,
    element: null,
    order: 0,
    ...node,
  };
  const unregister = getHvAgentInternals(bridge).register(record);
  return { record, unregister };
};

describe("snapshot and query", () => {
  it("builds a tree following React nesting, in page order, without hidden nodes", () => {
    const { bridge } = setup();
    const [screenNode, ...rest] = bridge.snapshot();
    expect(rest).toEqual([]);
    expect(screenNode).toMatchObject({
      id: "screen",
      role: "region",
      label: "Screen",
      state: { title: "Demo" },
    });
    expect(screenNode.children?.map((node) => node.id)).toEqual([
      "counter",
      "danger",
      "off",
    ]);
    expect(screenNode.children?.[0]).toMatchObject({
      state: { value: 0 },
      actions: [
        {
          name: "add",
          label: "Add",
          description: "Adds n to the count.",
          input: expect.any(Object),
        },
        { name: "explode", description: "Always fails." },
      ],
    });
    const danger = screenNode.children?.[1];
    // The mark's sentence is on the actions it gates, not repeated on the node.
    expect(danger).not.toHaveProperty("confirm");
    expect(danger?.children?.[0]).toMatchObject({
      id: "reset",
      actions: [{ name: "press", confirm: "Touches the danger zone" }],
    });
    expect(JSON.stringify(bridge.snapshot())).not.toContain("Inner");
  });

  it("queries by role and label, with the path", () => {
    const { bridge } = setup();
    expect(bridge.query({ role: "button" }).map((node) => node.id)).toEqual([
      "reset",
      "off",
    ]);
    expect(bridge.query({ label: "zone" })).toMatchObject([
      { id: "danger", path: ["Screen"] },
    ]);
    expect(bridge.query({ label: "inner" })).toEqual([]);
  });

  it("follows state and unregisters on unmount", async () => {
    const { bridge, rerender } = setup();
    await act(() =>
      bridge.act({ id: "counter", action: "add", input: { n: 2 } }),
    );
    expect(bridge.query({ id: "counter" })[0].state).toEqual({ value: 2 });
    rerender({ showCounter: false });
    expect(bridge.query({ id: "counter" })).toEqual([]);
    const result = await bridge.act({
      id: "counter",
      action: "add",
      input: { n: 1 },
    });
    expect(result).toMatchObject({
      ok: false,
      error: { code: "unknown_node" },
    });
  });

  it("notifies subscribers when a node's state changes", async () => {
    const { bridge } = setup();
    const listener = vi.fn();
    bridge.subscribe(listener);
    await act(() =>
      bridge.act({ id: "counter", action: "add", input: { n: 1 } }),
    );
    // The state change and the history entry.
    expect(listener.mock.calls.length).toBeGreaterThanOrEqual(2);
    listener.mockClear();
    bridge.subscribe(listener)();
    expect(listener).not.toHaveBeenCalled();
  });

  it("takes confirm and hidden as node options", async () => {
    const confirm = vi.fn(async () => false);
    const bridge = createHvAgentBridge({ confirm });
    render(
      wrap(
        bridge,
        <>
          <HvAgentNode
            agent={{
              id: "zone",
              role: "region",
              label: "Zone",
              confirm: "Changes the zone",
            }}
          >
            <HvAgentNode
              agent={{
                id: "child",
                role: "button",
                label: "Child",
                actions: { press: { description: "Press.", run: () => 1 } },
              }}
            />
          </HvAgentNode>
          <HvAgentNode
            agent={{ id: "gone", role: "region", label: "Gone", hidden: true }}
          >
            <HvAgentNode agent={{ id: "below", role: "button", label: "B" }} />
          </HvAgentNode>
        </>,
      ),
    );
    expect(bridge.query({ id: "child" })[0].actions[0].confirm).toBe(
      "Changes the zone",
    );
    expect(bridge.query({ id: "below" })).toEqual([]);
    expect(await bridge.act({ id: "child", action: "press" })).toMatchObject({
      error: { code: "cancelled" },
    });
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({ confirm: "Changes the zone" }),
    );
  });

  it("renders the node as the given component, a display: contents div by default", () => {
    const bridge = createHvAgentBridge();
    render(
      wrap(
        bridge,
        <>
          <HvAgentNode
            agent={{ id: "a", role: "region", label: "A" }}
            data-testid="a"
          />
          <HvAgentNode
            agent={{ id: "b", role: "region", label: "B" }}
            component="section"
            data-testid="b"
          />
        </>,
      ),
    );
    expect(screen.getByTestId("a").tagName).toBe("DIV");
    expect(getComputedStyle(screen.getByTestId("a")).display).toBe("contents");
    expect(screen.getByTestId("b").tagName).toBe("SECTION");
    expect(bridge.snapshot().map((node) => node.id)).toEqual(["a", "b"]);
  });
});

describe("registration", () => {
  it("registers once under StrictMode, and nothing is left after unmount", async () => {
    const bridge = createHvAgentBridge();
    const view = render(<StrictMode>{wrap(bridge, <Screen />)}</StrictMode>);
    expect(bridge.query().map((node) => node.id)).toEqual([
      "screen",
      "counter",
      "danger",
      "reset",
      "off",
    ]);
    expect(
      await act(() =>
        bridge.act({ id: "counter", action: "add", input: { n: 1 } }),
      ),
    ).toMatchObject({ ok: true });
    view.unmount();
    expect(bridge.snapshot()).toEqual([]);
  });

  it("mounts and unmounts a parent and its child in the same commit", () => {
    const bridge = createHvAgentBridge();
    function Tree({ show }: { show: boolean }) {
      return show ? (
        <HvAgentNode agent={{ id: "parent", role: "region", label: "P" }}>
          <HvAgentNode agent={{ id: "child", role: "button", label: "C" }} />
        </HvAgentNode>
      ) : null;
    }
    const view = render(wrap(bridge, <Tree show={false} />));
    expect(bridge.snapshot()).toEqual([]);
    view.rerender(wrap(bridge, <Tree show />));
    expect(bridge.snapshot()).toMatchObject([
      { id: "parent", children: [{ id: "child" }] },
    ]);
    view.rerender(wrap(bridge, <Tree show={false} />));
    expect(bridge.snapshot()).toEqual([]);
    view.rerender(wrap(bridge, <Tree show />));
    expect(bridge.query({ id: "child" })).toMatchObject([{ path: ["P"] }]);
  });

  it("refuses a node that is its own parent, and survives cycles", () => {
    const bridge = createHvAgentBridge();
    expect(() => rawNode(bridge, { id: "loop", parentId: "loop" })).toThrow(
      "can't be its own parent",
    );
    rawNode(bridge, { id: "a", parentId: "b" });
    rawNode(bridge, { id: "b", parentId: "a" });
    rawNode(bridge, { id: "root" });
    expect(bridge.snapshot().map((node) => node.id)).toEqual(["root"]);
    expect(bridge.query({ id: "a" })).toMatchObject([{ path: ["b"] }]);
  });

  it("throws in development on a duplicate id", () => {
    const bridge = createHvAgentBridge();
    rawNode(bridge, { id: "same" });
    expect(() => rawNode(bridge, { id: "same" })).toThrow(
      'id "same" is registered twice',
    );
  });

  it("keeps a stack of duplicates in production: unmounting one leaves the other", () => {
    vi.stubEnv("DEV", false);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const bridge = createHvAgentBridge();
      const first = rawNode(bridge, { id: "same", label: "First" });
      const second = rawNode(bridge, { id: "same", label: "Second" });
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining("registered twice"),
      );
      expect(bridge.query({ id: "same" })).toMatchObject([{ label: "Second" }]);
      first.unregister();
      expect(bridge.query({ id: "same" })).toMatchObject([{ label: "Second" }]);
      second.unregister();
      expect(bridge.query({ id: "same" })).toEqual([]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("refuses unknown schema keywords at registration in development", () => {
    const bridge = createHvAgentBridge();
    expect(() =>
      rawNode(bridge, {
        id: "bad",
        actions: {
          go: {
            description: "Go.",
            input: { type: "object", pattern: "x" } as never,
            run: () => {},
          },
        },
      }),
    ).toThrow('unsupported keyword "pattern"');
  });

  it("warns in development when a node has no element for DOM marks", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    function Bare() {
      useHvAgent({ id: "bare", role: "button", label: "Bare" });
      return null;
    }
    render(wrap(createHvAgentBridge(), <Bare />));
    await waitFor(() =>
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('node "bare" has no element'),
      ),
    );
  });
});

describe("act", () => {
  it("runs an action and returns its result", async () => {
    const { bridge } = setup();
    const result = await act(() =>
      bridge.act({ id: "counter", action: "add", input: { n: 3 } }),
    );
    expect(result).toEqual({
      ok: true,
      id: "counter",
      action: "add",
      result: { added: 3 },
    });
    expect(screen.getByText("3")).toBeInTheDocument();
  });

  it("resolves after React commits, so a snapshot right after sees the change (no RTL act)", async () => {
    const { bridge } = setup();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await bridge.act({
      id: "counter",
      action: "add",
      input: { n: 2 },
    });
    expect(result.ok).toBe(true);
    expect(bridge.query({ id: "counter" })[0].state).toEqual({ value: 2 });
  });

  it("targets ids only: a label is refused, with a hint", async () => {
    const { bridge } = setup();
    expect(
      await bridge.act({ id: "Count", action: "add", input: { n: 1 } }),
    ).toMatchObject({
      ok: false,
      error: {
        code: "unknown_node",
        message: expect.stringContaining("use the node's id (counter)"),
      },
    });
  });

  it("returns structured errors", async () => {
    const { bridge } = setup();
    expect(await bridge.act({ id: "nope", action: "add" })).toMatchObject({
      ok: false,
      error: {
        code: "unknown_node",
        details: expect.arrayContaining(["counter (form-field: Count)"]),
      },
    });
    expect(await bridge.act({ id: "inner", action: "press" })).toMatchObject({
      error: { code: "unknown_node" },
    });
    expect(
      await bridge.act({ id: "counter", action: "toString" }),
    ).toMatchObject({
      error: { code: "unknown_action", details: ["add", "explode"] },
    });
    expect(
      await bridge.act({ id: "counter", action: "add", input: { n: "2" } }),
    ).toMatchObject({
      error: {
        code: "invalid_input",
        details: ["input.n must be integer, got string"],
      },
    });
    expect(await bridge.act({ id: "counter", action: "add" })).toMatchObject({
      error: { code: "invalid_input", details: ["input.n is required"] },
    });
    expect(await bridge.act({ id: "off", action: "press" })).toMatchObject({
      error: { code: "disabled" },
    });
    expect(
      await bridge.act({ id: "counter", action: "explode" }),
    ).toMatchObject({
      error: { code: "failed", message: "Boom" },
    });
  });

  it("refuses prototype keys and passes run only declared keys", async () => {
    const bridge = createHvAgentBridge();
    const run = vi.fn();
    rawNode(bridge, {
      id: "form",
      actions: {
        save: {
          description: "Saves.",
          input: {
            type: "object",
            properties: { name: { type: "string" } },
            additionalProperties: false,
          },
          run,
        },
      },
    });
    const refused = await Promise.all(
      [
        JSON.parse('{"__proto__": {"admin": true}}'),
        { constructor: "x" },
        { toString: "x" },
        { name: "a", prototype: 1 },
      ].map((input) => bridge.act({ id: "form", action: "save", input })),
    );
    for (const result of refused) {
      expect(result).toMatchObject({ error: { code: "invalid_input" } });
    }
    expect(run).not.toHaveBeenCalled();
    const input = { name: "Ana" };
    await bridge.act({ id: "form", action: "save", input });
    expect(run).toHaveBeenCalledWith({ name: "Ana" });
    expect(run.mock.calls[0][0]).not.toBe(input);
  });

  it("accepts only undefined or {} for an action without an input schema", async () => {
    const bridge = createHvAgentBridge();
    const run = vi.fn();
    rawNode(bridge, {
      id: "b",
      actions: { press: { description: "Press.", run } },
    });
    expect(await bridge.act({ id: "b", action: "press" })).toMatchObject({
      ok: true,
    });
    expect(
      await bridge.act({ id: "b", action: "press", input: {} }),
    ).toMatchObject({ ok: true });
    const refused = await Promise.all(
      [{ a: 1 }, "x", 0, null, []].map((input) =>
        bridge.act({ id: "b", action: "press", input }),
      ),
    );
    for (const result of refused) {
      expect(result).toMatchObject({ error: { code: "invalid_input" } });
    }
    expect(run).toHaveBeenCalledTimes(2);
    expect(run).toHaveBeenCalledWith(undefined);
  });

  it("refuses an action whose schema is invalid, in production too", async () => {
    vi.stubEnv("DEV", false);
    try {
      const bridge = createHvAgentBridge();
      const run = vi.fn();
      rawNode(bridge, {
        id: "bad",
        actions: {
          go: {
            description: "Go.",
            input: { type: "object", oneOf: [] } as never,
            run,
          },
        },
      });
      expect(
        await bridge.act({ id: "bad", action: "go", input: {} }),
      ).toMatchObject({
        error: {
          code: "failed",
          details: ['input: unsupported keyword "oneOf"'],
        },
      });
      expect(run).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("records every act in the history", async () => {
    const { bridge } = setup();
    await act(() =>
      bridge.act(
        { id: "counter", action: "add", input: { n: 1 } },
        { agent: "test-agent" },
      ),
    );
    await bridge.act({ id: "counter", action: "nope" });
    expect(bridge.history()).toMatchObject([
      {
        seq: 1,
        agent: "test-agent",
        id: "counter",
        label: "Count",
        role: "form-field",
        action: "add",
        input: { n: 1 },
        outcome: "ok",
      },
      { seq: 2, agent: "agent", action: "nope", outcome: "unknown_action" },
    ]);
    bridge.clearHistory();
    expect(bridge.history()).toEqual([]);
  });

  it.each([
    [0, 0],
    [-5, 0],
    [1, 1],
    [2.7, 2],
    [Infinity, 3],
  ])("keeps at most maxHistory=%s entries (%s of 3)", async (max, kept) => {
    const bridge = createHvAgentBridge({ maxHistory: max });
    // Acts run one at a time, in the order they were called.
    await Promise.all(
      [1, 2, 3].map(() => bridge.act({ id: "nope", action: "x" })),
    );
    expect(bridge.history()).toHaveLength(kept);
    if (kept > 0) expect(bridge.history().at(-1)?.seq).toBe(3);
  });

  it("redacts secret input in the history, allow and confirm, but run gets it", async () => {
    const allow = vi.fn(() => true);
    const confirm = vi.fn(async () => true);
    const bridge = createHvAgentBridge({ allow, confirm });
    const run = vi.fn();
    rawNode(bridge, {
      id: "login",
      actions: {
        signIn: {
          description: "Signs in.",
          confirm: true,
          secret: ["token"],
          input: {
            type: "object",
            properties: {
              user: { type: "string" },
              password: { type: "string", writeOnly: true },
              pin: { type: "string", secret: true },
              token: { type: "string" },
            },
            additionalProperties: false,
          },
          run,
        },
      },
    });
    const input = { user: "ana", password: "hunter2", pin: "1234", token: "t" };
    await bridge.act({ id: "login", action: "signIn", input });
    const redacted = {
      user: "ana",
      password: "[redacted]",
      pin: "[redacted]",
      token: "[redacted]",
    };
    expect(run).toHaveBeenCalledWith(input);
    expect(allow).toHaveBeenCalledWith(
      expect.objectContaining({ input: redacted }),
    );
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({ input: redacted }),
    );
    expect(bridge.history()[0].input).toEqual(redacted);
    expect(JSON.stringify(bridge.history())).not.toContain("hunter2");
  });

  it("times out an action whose run doesn't finish", async () => {
    const bridge = createHvAgentBridge({ timeout: 20 });
    rawNode(bridge, {
      id: "slow",
      actions: {
        go: { description: "Never ends.", run: () => new Promise(() => {}) },
      },
    });
    expect(await bridge.act({ id: "slow", action: "go" })).toMatchObject({
      ok: false,
      error: { code: "timeout" },
    });
    // The queue moves on.
    expect(await bridge.act({ id: "slow", action: "nope" })).toMatchObject({
      error: { code: "unknown_action" },
    });
  });

  it("refuses an act started from inside a run", async () => {
    const bridge = createHvAgentBridge();
    let nested: Promise<unknown> | undefined;
    rawNode(bridge, {
      id: "outer",
      actions: {
        go: {
          description: "Calls act.",
          run: () => {
            nested = bridge.act({ id: "outer", action: "go" });
          },
        },
      },
    });
    expect(await bridge.act({ id: "outer", action: "go" })).toMatchObject({
      ok: true,
    });
    expect(await nested).toMatchObject({
      ok: false,
      error: {
        code: "busy",
        message: expect.stringContaining("inside an action's run"),
      },
    });
  });

  it("answers busy while a confirmation waits, instead of queueing", async () => {
    let approve: (value: boolean) => void = () => {};
    const bridge = createHvAgentBridge({
      confirm: () =>
        new Promise<boolean>((resolve) => {
          approve = resolve;
        }),
    });
    const run = vi.fn();
    rawNode(bridge, {
      id: "gated",
      actions: { go: { description: "Go.", confirm: true, run } },
    });
    rawNode(bridge, {
      id: "free",
      actions: { go: { description: "Go.", run } },
    });
    const first = bridge.act({ id: "gated", action: "go" });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(await bridge.act({ id: "free", action: "go" })).toMatchObject({
      ok: false,
      error: { code: "busy" },
    });
    approve(true);
    expect(await first).toMatchObject({ ok: true });
    expect(await bridge.act({ id: "free", action: "go" })).toMatchObject({
      ok: true,
    });
  });
});

describe("permissions", () => {
  it("denies when allow says no, and never runs the action", async () => {
    const allow = vi.fn((request) => request.action !== "add");
    const { bridge } = setup({ allow });
    expect(
      await bridge.act({ id: "counter", action: "add", input: { n: 1 } }),
    ).toMatchObject({
      ok: false,
      error: { code: "denied" },
    });
    expect(allow).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "counter",
        action: "add",
        input: { n: 1 },
        label: "Count",
      }),
    );
    expect(screen.getByText("0")).toBeInTheDocument();
  });

  it("checks allow before input is acted on, after it is validated", async () => {
    const allow = vi.fn(() => true);
    const { bridge } = setup({ allow });
    await bridge.act({ id: "counter", action: "add", input: { n: -1 } });
    expect(allow).not.toHaveBeenCalled();
  });

  it("applies a second, per-call allow (WebMCP's) after the bridge's", async () => {
    const { bridge } = setup({ allow: () => true });
    expect(
      await bridge.act(
        { id: "counter", action: "add", input: { n: 1 } },
        { allow: async () => false },
      ),
    ).toMatchObject({
      error: { code: "denied" },
    });
  });
});

describe("confirmation", () => {
  it("waits for confirm on a confirm-gated action: approve runs it", async () => {
    const confirm = vi.fn(async () => true);
    const { bridge } = setup(
      { confirm },
      { confirm: "Adds to the shared count" },
    );
    expect(bridge.query({ id: "counter" })[0].actions[0].confirm).toBe(
      "Adds to the shared count",
    );
    const result = await act(() =>
      bridge.act({ id: "counter", action: "add", input: { n: 5 } }),
    );
    expect(result.ok).toBe(true);
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        confirm: "Adds to the shared count",
        actionLabel: "Add",
      }),
    );
    expect(bridge.history()[0].confirm).toBe("Adds to the shared count");
  });

  it("cancel does not run it", async () => {
    const { bridge } = setup({ confirm: async () => false }, { confirm: true });
    expect(
      await bridge.act({ id: "counter", action: "add", input: { n: 5 } }),
    ).toMatchObject({
      ok: false,
      error: { code: "cancelled" },
    });
    expect(screen.getByText("0")).toBeInTheDocument();
    expect(bridge.history()[0]).toMatchObject({
      outcome: "cancelled",
      confirm: "Adds n to the count.",
    });
  });

  it("honours data-agent-confirm around a node", async () => {
    const confirm = vi.fn(async () => false);
    const { bridge } = setup({ confirm });
    expect(await bridge.act({ id: "reset", action: "press" })).toMatchObject({
      error: { code: "cancelled" },
    });
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({ confirm: "Touches the danger zone" }),
    );
  });

  it("refuses confirm-gated actions when nobody can confirm", async () => {
    const { bridge } = setup();
    expect(await bridge.act({ id: "reset", action: "press" })).toMatchObject({
      error: {
        code: "cancelled",
        message: expect.stringContaining("Needs a person"),
      },
    });
  });

  it("times out when nobody answers", async () => {
    const { bridge } = setup({
      confirm: () => new Promise(() => {}),
      timeout: 20,
    });
    expect(await bridge.act({ id: "reset", action: "press" })).toMatchObject({
      error: {
        code: "cancelled",
        message: expect.stringContaining("No answer"),
      },
    });
  });

  it("does not ask when allow already refused", async () => {
    const confirm = vi.fn(async () => true);
    const { bridge } = setup({ allow: () => false, confirm });
    await bridge.act({ id: "reset", action: "press" });
    expect(confirm).not.toHaveBeenCalled();
  });

  describe("checks the node again after the person answers", () => {
    const gated = (
      bridge: HvAgentBridge,
      node: Partial<HvAgentNodeOptions> = {},
    ) => {
      const run = vi.fn(() => "ran");
      const { record, unregister } = rawNode(bridge, {
        id: "target",
        actions: { go: { description: "Go.", confirm: "Go?", run } },
        ...(node as Partial<HvAgentNodeRecord>),
      });
      return { run, record, unregister };
    };

    it("runs the action as it is now", async () => {
      const bridge = createHvAgentBridge({
        confirm: async () => {
          const internals = getHvAgentInternals(bridge);
          internals.update(target.record, {
            ...target.record,
            actions: {
              go: { description: "Go.", confirm: "Go?", run: fresh },
            },
          });
          return true;
        },
      });
      const fresh = vi.fn(() => "fresh");
      const target = gated(bridge);
      expect(await bridge.act({ id: "target", action: "go" })).toMatchObject({
        ok: true,
        result: "fresh",
      });
      expect(target.run).not.toHaveBeenCalled();
    });

    it.each([
      [
        "unmounted",
        "unknown_node",
        (t: ReturnType<typeof gated>) => t.unregister(),
      ],
      [
        "hidden",
        "unknown_node",
        (t: ReturnType<typeof gated>) => {
          t.record.hidden = true;
        },
      ],
      [
        "disabled",
        "disabled",
        (t: ReturnType<typeof gated>) => {
          t.record.state = { disabled: true };
        },
      ],
      [
        "replaced",
        "cancelled",
        (t: ReturnType<typeof gated>, bridge: HvAgentBridge) => {
          t.unregister();
          rawNode(bridge, { id: "target", actions: t.record.actions });
        },
      ],
      [
        "re-worded",
        "cancelled",
        (t: ReturnType<typeof gated>) => {
          t.record.actions = {
            go: { ...t.record.actions!.go, confirm: "Something else?" },
          };
        },
      ],
    ] as const)(
      "doesn't run when the node was %s meanwhile (%s)",
      async (_, code, change) => {
        const bridge = createHvAgentBridge({
          confirm: async () => {
            change(target, bridge);
            return true;
          },
        });
        const target = gated(bridge);
        const { run } = target;
        expect(await bridge.act({ id: "target", action: "go" })).toMatchObject({
          ok: false,
          error: { code },
        });
        expect(run).not.toHaveBeenCalled();
      },
    );
  });
});

describe("HvAgentConfirmDialog", () => {
  it("asks a question named after the action, focuses Cancel, and shows the input apart", async () => {
    const { bridge } = setup({}, { confirm: "Adds to the shared count" }, true);

    const approved = bridge.act(
      { id: "counter", action: "add", input: { n: 4 } },
      { agent: "webmcp" },
    );
    const dialog = await screen.findByRole("alertdialog");
    expect(screen.getByRole("heading", { name: "Add?" })).toBeInTheDocument();
    expect(dialog).toHaveTextContent("Requested by an agent");
    expect(dialog).toHaveAccessibleDescription("Adds to the shared count");
    expect(dialog).toHaveTextContent("TargetCount");
    expect(dialog).toHaveTextContent("Requested bywebmcp");
    expect(dialog).not.toHaveTextContent("form-field");
    const input = screen.getByRole("region", { name: "Agent's input" });
    expect(input).toHaveTextContent("n4");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(await approved).toMatchObject({ ok: true });
    await waitFor(() => expect(screen.getByText("4")).toBeInTheDocument());

    const cancelled = bridge.act({
      id: "counter",
      action: "add",
      input: { n: 1 },
    });
    await screen.findByRole("alertdialog");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(await cancelled).toMatchObject({
      ok: false,
      error: { code: "cancelled" },
    });
    expect(screen.getByText("4")).toBeInTheDocument();
  });

  it("names an unlabelled action with its node, and truncates long input", async () => {
    const bridge = createHvAgentBridge();
    const long = "x".repeat(500);
    function Node() {
      const { ref } = useHvAgent({
        id: "doc",
        role: "region",
        label: "Report",
        actions: {
          publish: {
            description: "Publishes it.",
            confirm: true,
            input: { type: ["string", "object"] },
            run: () => {},
          },
        },
      });
      return <div ref={ref} />;
    }
    render(wrap(bridge, <Node />, true));
    const pending = bridge.act({ id: "doc", action: "publish", input: long });
    await screen.findByRole("alertdialog");
    expect(
      screen.getByRole("heading", { name: "Publish “Report”?" }),
    ).toBeInTheDocument();
    const input = screen.getByRole("region", { name: "Agent's input" });
    expect(input.textContent!.length).toBeLessThan(200);
    expect(input).toHaveTextContent("…");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await pending;
  });
});
