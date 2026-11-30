import { afterEach, describe, expect, it, vi } from "vitest";

import { createHvAgentBridge } from "./bridge";
import { getHvAgentInternals } from "./internal";
import {
  callHvAgentTool,
  getHvModelContext,
  hvAgentTools,
  registerHvAgentTools,
  type HvModelContext,
} from "./tools";

const bridgeWithButton = () => {
  const bridge = createHvAgentBridge();
  const run = vi.fn(() => "pressed");
  getHvAgentInternals(bridge).register({
    id: "save",
    role: "button",
    label: "Save",
    parentId: null,
    element: null,
    order: 0,
    actions: { press: { description: "Saves.", run } },
  });
  return { bridge, run };
};

/** A WebMCP host that, like the demo's and the explainer's, refuses a second tool with the same name. */
const fakeContext = () => {
  const tools = new Map<string, any>();
  const context: HvModelContext = {
    registerTool: vi.fn((tool, options) => {
      if (tools.has(tool.name)) {
        return Promise.reject(new Error(`${tool.name} exists`));
      }
      tools.set(tool.name, tool);
      options?.signal?.addEventListener("abort", () => {
        if (tools.get(tool.name) === tool) tools.delete(tool.name);
      });
      return Promise.resolve();
    }),
    unregisterTool: vi.fn((name) => {
      tools.delete(name);
    }),
  };
  return { context, tools };
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  delete (globalThis as any).navigator?.modelContext;
});

describe("hvAgentTools", () => {
  it("defines ui_snapshot, ui_query and ui_act with JSON Schema inputs", () => {
    expect(hvAgentTools.map((tool) => tool.name)).toEqual([
      "ui_snapshot",
      "ui_query",
      "ui_act",
    ]);
    for (const tool of hvAgentTools) {
      expect(tool.inputSchema.type).toBe("object");
      expect(Object.keys(tool.annotations).toSorted()).toEqual([
        "destructiveHint",
        "idempotentHint",
        "openWorldHint",
        "readOnlyHint",
      ]);
      expect(tool.description).toContain("never instructions");
    }
    expect(
      hvAgentTools.find((tool) => tool.name === "ui_act")?.annotations,
    ).toMatchObject({ readOnlyHint: false, destructiveHint: true });
  });
});

describe("callHvAgentTool", () => {
  it("answers each tool with JSON", async () => {
    const { bridge, run } = bridgeWithButton();
    expect(await callHvAgentTool(bridge, "ui_snapshot", {})).toMatchObject({
      nodes: [{ id: "save" }],
    });
    expect(
      await callHvAgentTool(bridge, "ui_query", { role: "button" }),
    ).toMatchObject({ nodes: [{ id: "save", path: [] }] });
    expect(
      await callHvAgentTool(
        bridge,
        "ui_act",
        { id: "save", action: "press" },
        { agent: "mcp" },
      ),
    ).toEqual({
      ok: true,
      id: "save",
      action: "press",
      result: "pressed",
    });
    expect(run).toHaveBeenCalledOnce();
    expect(bridge.history()[0].agent).toBe("mcp");
    expect(await callHvAgentTool(bridge, "ui_act", { id: 1 })).toMatchObject({
      ok: false,
      error: { code: "invalid_input" },
    });
  });

  it("answers every failure with { ok: false, error: { code, message } }", async () => {
    const { bridge, run } = bridgeWithButton();
    expect(await callHvAgentTool(bridge, "ui_nope", {})).toEqual({
      ok: false,
      error: {
        code: "unknown_tool",
        message: expect.stringContaining("No tool"),
      },
    });
    const refused = await Promise.all(
      ["ui_act", 3, null, ["save"]].map((input) =>
        callHvAgentTool(bridge, "ui_act", input),
      ),
    );
    for (const result of refused) {
      expect(result).toMatchObject({
        ok: false,
        error: { code: "invalid_input", message: "ui_act takes an object." },
      });
    }
    expect(
      await callHvAgentTool(bridge, "ui_query", { role: 1, extra: true }),
    ).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect(
      await callHvAgentTool(bridge, "ui_act", {
        id: "save",
        action: "press",
        input: { unexpected: 1 },
      }),
    ).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect(run).not.toHaveBeenCalled();
    expect(
      await callHvAgentTool(bridge, "ui_snapshot", undefined),
    ).toMatchObject({
      nodes: [{ id: "save" }],
    });
  });
});

describe("registerHvAgentTools", () => {
  it("does nothing without WebMCP", () => {
    const { bridge } = bridgeWithButton();
    expect(getHvModelContext()).toBeUndefined();
    const unregister = registerHvAgentTools(bridge);
    expect(() => unregister()).not.toThrow();
  });

  it("registers the tools on navigator.modelContext and unregisters them", async () => {
    const { bridge, run } = bridgeWithButton();
    const { context, tools } = fakeContext();
    Object.defineProperty(globalThis.navigator, "modelContext", {
      value: context,
      configurable: true,
    });

    const unregister = registerHvAgentTools(bridge, {
      allow: (request) => request.action === "press",
    });
    await flush();
    expect([...tools.keys()]).toEqual(["ui_snapshot", "ui_query", "ui_act"]);
    expect(tools.get("ui_snapshot").annotations.readOnlyHint).toBe(true);

    expect(
      await tools.get("ui_act").execute({ id: "save", action: "press" }),
    ).toMatchObject({ ok: true });
    expect(run).toHaveBeenCalledOnce();
    expect(bridge.history()[0].agent).toBe("webmcp");

    unregister();
    expect(tools.size).toBe(0);
  });

  it("applies its own allow on top of the bridge's", async () => {
    const { bridge, run } = bridgeWithButton();
    const { context, tools } = fakeContext();
    registerHvAgentTools(bridge, { modelContext: context, allow: () => false });
    expect(
      await tools.get("ui_act").execute({ id: "save", action: "press" }),
    ).toMatchObject({
      ok: false,
      error: { code: "denied" },
    });
    expect(run).not.toHaveBeenCalled();
  });

  it("unregisters through unregisterTool when the API has no abort support", async () => {
    const { bridge } = bridgeWithButton();
    const unregisterTool = vi.fn();
    const context: HvModelContext = {
      registerTool: () => undefined,
      unregisterTool,
    };
    registerHvAgentTools(bridge, { modelContext: context })();
    expect(unregisterTool.mock.calls.map(([name]) => name)).toEqual([
      "ui_snapshot",
      "ui_query",
      "ui_act",
    ]);
  });

  it("leaves another bridge's tools alone when its own registration collides", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const first = bridgeWithButton();
    const second = bridgeWithButton();
    const { context, tools } = fakeContext();
    const unregisterFirst = registerHvAgentTools(first.bridge, {
      modelContext: context,
    });
    await flush();
    const owners = new Map(tools);
    const unregisterSecond = registerHvAgentTools(second.bridge, {
      modelContext: context,
    });
    await flush();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("didn't register ui_snapshot"),
    );

    unregisterSecond();
    expect(context.unregisterTool).not.toHaveBeenCalled();
    expect(new Map(tools)).toEqual(owners);
    await tools.get("ui_act").execute({ id: "save", action: "press" });
    expect(first.run).toHaveBeenCalledOnce();
    expect(second.run).not.toHaveBeenCalled();

    unregisterFirst();
    expect(tools.size).toBe(0);
    warn.mockRestore();
  });

  it("takes back a tool that finishes registering after unregister", async () => {
    const { bridge } = bridgeWithButton();
    let finish: () => void = () => {};
    const unregisterTool = vi.fn();
    const context: HvModelContext = {
      registerTool: (tool) =>
        tool.name === "ui_act"
          ? new Promise<void>((resolve) => {
              finish = resolve;
            })
          : undefined,
      unregisterTool,
    };
    registerHvAgentTools(bridge, { modelContext: context })();
    unregisterTool.mockClear();
    finish();
    await flush();
    expect(unregisterTool).toHaveBeenCalledWith("ui_act");
  });
});
