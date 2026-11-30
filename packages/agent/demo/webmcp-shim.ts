/**
 * A stand-in for a browser's WebMCP host, for the demo and its Playwright
 * script: it installs `navigator.modelContext.registerTool` and exposes
 * `window.webmcpHost` so a script can list and call the registered tools the
 * way a browser's agent would. Real browsers provide `modelContext` themselves.
 */

interface RegisteredTool {
  name: string;
  description: string;
  inputSchema: unknown;
  annotations?: unknown;
  execute: (input: unknown) => Promise<unknown>;
}

export interface WebMcpHost {
  listTools: () => Omit<RegisteredTool, "execute">[];
  callTool: (name: string, input?: unknown) => Promise<unknown>;
  calls: { name: string; input: unknown; result: unknown }[];
}

declare global {
  interface Window {
    webmcpHost?: WebMcpHost;
  }
}

export function installWebMcpShim() {
  const tools = new Map<string, RegisteredTool>();
  const calls: WebMcpHost["calls"] = [];

  const modelContext = {
    registerTool(tool: RegisteredTool, options?: { signal?: AbortSignal }) {
      if (tools.has(tool.name)) {
        return Promise.reject(new Error(`Tool ${tool.name} already exists`));
      }
      tools.set(tool.name, tool);
      options?.signal?.addEventListener("abort", () => tools.delete(tool.name));
      return Promise.resolve();
    },
  };
  Object.defineProperty(navigator, "modelContext", {
    value: modelContext,
    configurable: true,
  });

  window.webmcpHost = {
    listTools: () =>
      [...tools.values()].map(({ execute: _execute, ...tool }) => tool),
    callTool: async (name, input = {}) => {
      const tool = tools.get(name);
      if (!tool) throw new Error(`No tool ${name}`);
      const result = await tool.execute(input);
      calls.push({ name, input, result });
      return result;
    },
    calls,
  };
}
