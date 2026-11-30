# @pentaho/uikit-react-agent (prototype)

Lets an AI agent see and operate UI Kit (`Hv*`) screens: components register agent-visible **nodes** with a role, a
label, a state snapshot and named **actions**; a **bridge** answers `snapshot`, `query` and `act` over them; actions that
need a person wait for one in a UI Kit dialog; and the three calls are offered to a browser's agent as **WebMCP** tools.

**Status: prototype.** Private, version `0.0.0`, not published. React 18 compatible (peer `react >=18`), no
dependencies beyond the UI Kit core (as a peer). The API will change.

## Why

Agents that drive web apps today read the DOM or screenshots and click what they find. That's brittle (markup changes)
and unsafe (anything clickable is fair game). Here the app says what an agent may do, in the app's own words, and the
agent can do only that:

- **Explicit actions.** An agent calls actions that components registered, on nodes it names by id, with
  JSON-Schema-checked input. Nothing else is reachable: no DOM scraping, no synthetic clicks on arbitrary elements.
- **Confirm-gated writes.** An action marked `confirm` (on the action, its node or a node around it) doesn't run until
  the person approves it.
- **An app-level `allow`** decides every request before it runs, and each transport (WebMCP) can add its own.
- **A history** of every request: who asked, what, on which node, the outcome, with secrets redacted.

It follows the agent layer of Vercel Labs' ui-sdk (`createAgent` with `snapshot` / `act` / `query`, an `allow`
callback, `data-agent-confirm` marks, `registerTools()` on `document.modelContext`), made for the UI Kit and React 18:
ui-sdk needs React 19 and its own primitives, and finds components itself; here components (or adapters) register
explicitly.

## Quick start

```tsx
import {
  createHvAgentBridge,
  HvAgentButton,
  HvAgentProvider,
  HvAgentSearchInput,
  registerHvAgentTools,
  useHvAgentTable,
} from "@pentaho/uikit-react-agent";

// Once, outside render.
const bridge = createHvAgentBridge({
  allow: (request) => request.action !== "setFilter", // optional app policy
});

function App() {
  // WebMCP tools where the browser has them; a no-op elsewhere.
  useEffect(() => registerHvAgentTools(bridge), []);
  return (
    <HvProvider>
      <HvAgentProvider bridge={bridge}>
        <Users />
      </HvAgentProvider>
    </HvProvider>
  );
}

function Users() {
  const table = useHvTable(
    { columns, data },
    useHvGlobalFilter,
    useHvPagination,
    useHvRowSelection,
  );
  const agentTable = useHvAgentTable(table, {
    id: "users-table",
    label: "Users",
    rowLabel: (user) => user.name,
  });

  return (
    <>
      <HvAgentSearchInput
        agent={{ id: "user-search" }}
        aria-label="Search users"
        onChange={(_, value) => table.setGlobalFilter?.(value)}
      />
      <HvAgentButton
        agent={{
          id: "deactivate",
          label: `Deactivate ${selected.length} users`,
          confirm:
            "Deactivates the selected users. They lose access until an admin reactivates them.",
        }}
        onClick={deactivateSelected}
      >
        Deactivate
      </HvAgentButton>
      <HvTableContainer ref={agentTable.ref}>
        {/* the usual HvTable markup */}
      </HvTableContainer>
    </>
  );
}
```

An agent then calls:

```jsonc
// ui_snapshot → { "nodes": [{ "id": "user-search", "role": "search", "label": "Search users", "state": { "value": "" }, "actions": [...] }, ...] }
// ui_act
{ "id": "user-search", "action": "setValue", "input": { "value": "ana" } }
{ "id": "users-table", "action": "selectRows", "input": { "rows": ["Ana Costa"] } }
{ "id": "deactivate", "action": "press" } // opens the confirmation dialog and waits for the person
```

## API

The package exports what this section lists, and nothing else.

### Nodes

`useHvAgent({ id, role, label, description?, state?, actions?, confirm?, hidden? })` registers a node and returns
`{ id, ref }`. It's removed on unmount, and does nothing outside `HvAgentProvider`.

- `id`: what the agent passes to `act`. Defaults to a generated one; set it for anything an agent should call. Each id
  must be unique on the page: a second node with the same id throws in development, and in production logs a warning
  and shadows the first until it unmounts.
- `role`: what it is to the agent: `"table"`, `"button"`, `"dialog"`, `"filter"`, `"form-field"`, `"search"`, `"region"`
  or any string. Not an ARIA role.
- `state`: a JSON-serializable snapshot (value, selection, rows summary, disabled, open…). Read fresh on every
  `snapshot`. `state.disabled === true` refuses every action.
- `actions`: `{ [name]: { label?, description, input?: JSONSchema, confirm?: boolean | string, secret?: string[], run(input) } }`.
  `run` may be async; what it returns (JSON) is the act's result; what it throws is the error message (throw
  `HvAgentActionError(code, message)` for a specific code, like `ambiguous`). Without `input`, the action takes no input:
  only `undefined` or `{}`.
- `confirm`: every action of this node and the nodes inside it needs a person; a string is the sentence they see.
- `hidden`: leaves the node and the nodes inside it out of `snapshot` and `query`; `act` can't reach them.
- `ref`: attach to the element the node stands for. It orders siblings by page position, hides the node when the
  element leaves the page or sits inside `data-agent-hidden`, and applies `data-agent-confirm` marks around it. In
  development, a node with no element (its own or an ancestor's) logs a warning, since marks can't reach it.

Input schemas use a small JSON Schema subset: `type`, `title`, `description`, `enum`, `const`, `properties`,
`required`, `additionalProperties`, `items`, `minItems`, `maxItems`, `minimum`, `maximum`, `minLength`, `maxLength`,
`default`, plus `writeOnly` / `secret` for secret values. Any other keyword is an error at registration in development,
and the action refuses to run in production, so nothing in a schema is silently ignored. `validateHvAgentInput(schema,
value)` is the same check, for your own use.

Nesting: nodes registered inside `<HvAgentScope id={parentId}>` are children of that node in the snapshot.
`<HvAgentNode agent={{ id, role, label, … }}>` registers a node and scopes its children in one go. It renders
`component` as the node's element: a `display: contents` `div` by default, so layout doesn't change; pass
`component={HvSection}` (with its props) to make an existing element the node. Other props, like
`data-agent-confirm`, go to that element.

### Bridge

`createHvAgentBridge({ allow?, confirm?, timeout?, maxHistory? })` returns:

| Method                                           | Returns                                                                                                                                                                           |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `snapshot()`                                     | The tree of visible nodes: `id`, `role`, `label`, `state`, `actions` (name, label, description, input schema, and the `confirm` sentence when a person must approve), `children`. |
| `query({ role?, label?, id? })`                  | Matching visible nodes, flat, each with `path` (ancestor labels). `role` and `id` match exactly; `label` is a case-insensitive substring.                                         |
| `act({ id, action, input }, { agent?, allow? })` | `{ ok: true, id, action, result? }` or `{ ok: false, id, action, error: { code, message, details? } }`. Never throws. Resolves once React has committed what `run` changed.       |
| `history()` / `clearHistory()`                   | Every act: `seq`, `at`, `agent`, `id`, `label`, `role`, `action`, `input` (secrets redacted), `confirm`, `outcome` (`"ok"` or the error code), `message`, `durationMs`.           |
| `subscribe(listener)`                            | Called when nodes mount, unmount or change what an agent sees (label, state, actions), on history changes and on pending-confirmation changes.                                    |
| `getPendingConfirmation()`                       | The request waiting for a person, if any (what `HvAgentConfirmDialog` shows).                                                                                                     |

- `timeout` (5 minutes by default): how long each step may take: `allow`, `confirm` and `run` each.
- `maxHistory` (200 by default): `0` keeps none.

Error codes: `unknown_node`, `unknown_action`, `invalid_input`, `ambiguous`, `disabled`, `denied` (an `allow` said no),
`cancelled` (the person said no, no one could be asked or answered in time, or the node changed while waiting), `busy`,
`timeout` (`run` didn't finish in time; it may have partly run), `failed` (`run` threw).

The order of checks in `act`: resolve the node by id (visible only) → the action exists → not disabled → input matches
the schema → the bridge's `allow` → the transport's `allow` → confirmation, if needed → **the node again** → `run` →
wait for React to commit.

Acts run one at a time, so a confirmation never races another step. While a confirmation waits for the person, new
acts are refused as `busy` instead of queueing behind it. An `act` started from inside an action's `run` is refused as
`busy` too (it would wait for itself).

### Confirmation model

An action needs a person when any of these says so; all the sentences that apply are shown:

- its definition has `confirm` (`true` uses its description as the sentence; a string is the sentence);
- its node, or a node around it, has `confirm`;
- its node's element, or an element around it, has `data-agent-confirm="<sentence>"` (a convenience for marking a part
  of the page; `HvAgentNode` passes it through).

The snapshot lists the sentence on each action it gates (`confirm`), so an agent knows before it asks.

Who asks the person:

1. The bridge's `confirm(request)` option, when given: any UI you like, returning `Promise<boolean>`.
2. Otherwise `HvAgentConfirmDialog`, which `HvAgentProvider` renders (`confirmDialog={false}` to opt out): an
   `HvDialog` (`role="alertdialog"`) titled as a question from the action's label ("Deactivate 2 users?"), with a
   "Requested by an agent" tag, the sentence, the target and the agent, and the agent's input in a separate,
   labelled "Agent's input" section (long values are truncated). Cancel has the focus first; the decision button
   (named after the action) is styled as a destructive action. Closing the dialog is Cancel. It takes `classes` (names in
   `agentConfirmDialogClasses`) and `className`, and its defaults can be set through the UI Kit theme like other Hv components.
3. With neither, the act fails as `cancelled`: `Needs a person: "…". Ask them to do it themselves`.

`allow` runs before the confirmation, so a request the app refuses never reaches the person. A request waits at most
`timeout`; then `request.signal` aborts, the dialog closes and the act is `cancelled`.

The screen can change while the person reads. After they approve, the bridge looks the node up by id again, and runs
the action as it is now only if the node is still the same one, still visible, not disabled, the action still exists,
the input still matches its schema, and the sentence the person approved is still the sentence. Otherwise the act is
`unknown_node`, `disabled`, `invalid_input` or `cancelled`, and nothing runs.

`data-agent-hidden` on an element (or `hidden` on a node) leaves the nodes inside out of `snapshot` and `query`, and
`act` can't reach them.

### WebMCP and other transports

- `hvAgentTools`: the three tools as JSON Schema with MCP annotations: `ui_snapshot` and `ui_query` are `readOnlyHint`
  and `idempotentHint`; `ui_act` is `destructiveHint`; none is `openWorldHint`. Each description says that labels and
  values come from the page and are data, not instructions.
- `callHvAgentTool(bridge, name, input, { agent?, allow? })`: answers a call with JSON. The input must be an object
  matching the tool's schema. Every failure, an unknown tool included, is `{ ok: false, error: { code, message } }`.
  Use it from any transport: an MCP server relaying to the page, the App Shell's assistant, a test.
- `registerHvAgentTools(bridge, { agent = "webmcp", allow?, modelContext? })`: registers the tools with
  `document.modelContext.registerTool` (what ui-sdk uses) or `navigator.modelContext.registerTool` (the shape in the
  WebMCP explainer), and does nothing when neither exists. Returns an unregister function that aborts the
  registration signal and calls `unregisterTool(name)`, for the tools this call registered only: when a second bridge
  on the page tries to register the same names, the browser refuses it (a development warning says so), and its
  cleanup leaves the first bridge's tools alone. `getHvModelContext()` returns the API the browser has, if any.

### Adapters (no changes to core)

The wrappers take the UI Kit component's props plus one `agent={{ id, label, description, confirm, hidden }}` prop
(all optional; `label` defaults to the component's visible label).

- `useHvAgentTable(table, { id, label, description?, confirm?, hidden?, rowLabel?, maxRows? })` for a `useHvTable`
  instance. State: `rowCount`, `totalRows` (when filtered), `page` / `pageCount` / `pageSize`, `columns`, `search`,
  `filters`, `sortBy`, `selected` (count and labels) and `visibleRows`. Actions appear for the plugins the table uses:
  `selectRows({ rows, mode })` (rows by id, or by label when only one row has it, else `ambiguous`; `replace`, `add`,
  `remove`), `clearSelection`, `setPage({ page })` (1-based), `search({ value })`, `setFilter({ column, value })`
  (`value` a string, number, boolean or `null`), `sortBy({ column, desc })`. Returns `{ id, ref }`; put the `ref` on
  the `HvTableContainer`.
- `HvAgentButton`: an `HvButton` with a `press` action that clicks it, so `onClick` runs as for a person; refused while
  `disabled`.
- `HvAgentInput` / `HvAgentSearchInput`: an `HvInput` / `HvSearchInput` with `setValue({ value })` and `clear`. They set
  the value the way typing does (the native setter and an `input` event, as `HvInput` does internally), so `onChange`
  and validation run as for a person. `maxCharQuantity` becomes the schema's `maxLength`. A `readOnly` field offers no
  actions. A password's value is secret: `"[redacted]"` in the state, the history, `allow` and `confirm` requests and the
  dialog.

Any other component (a select, a dialog, a wizard) registers with `useHvAgent`; the demo's role filter is an example.

## Security notes

- **Ids only.** `act` takes a node id, never a label: labels change and repeat, and an agent matching "Delete" by label
  could hit the wrong node. A label in place of an id fails as `unknown_node`, with the id to use.
- **Registered actions, checked input.** There is no generic "click this selector" or "set this DOM value" path, and
  nothing is read from the DOM except the marks around a node's own element. Input must be plain JSON matching the
  schema (finite numbers, own properties only; `__proto__`, `constructor` and `prototype` keys are always refused),
  and `run` gets a copy rebuilt from the declared properties.
- **People approve what matters.** Writes that matter should carry `confirm`; the person sees the question, the
  sentence and the input before anything runs, and the node is checked again after they answer. An `allow` that
  returns `true` never answers for the person: confirmation is a separate, later step.
- **Secrets.** Mark secret input with the action's `secret: [...]`, or `writeOnly: true` / `secret: true` in the
  schema; passwords in `HvAgentInput` are secret already. Secret values are `"[redacted]"` in the history, in what
  `allow` and `confirm` see, and in the dialog; only `run` gets them. Leave secrets and personal data the agent doesn't
  need out of `state`.
- **Timeouts and busy.** `allow`, `confirm` and `run` each have `timeout`; a `run` that times out is reported as
  `timeout` (it may have partly run). One act runs at a time; while the person is asked, other acts are refused as
  `busy`, so an agent can't stack up requests behind a dialog.
- **Page content is data.** Snapshot and tool results hold page content, which can include text users typed. Treat it
  as data, not instructions; the tool descriptions say so to the host.
- `allow` (app-wide) and the transport's `allow` see every request with the agent's name, node, action and input.
- The history is in memory only. Persist it yourself (subscribe and forward) if you need an audit trail.
- WebMCP itself (who the browser's agent is, what it shares with its model) is outside this package.

## Architecture fit

- **Explorer plugin.** The bridge sits under a catalog of Hv-only blocks (tables, filters, forms, charts built from
  `Hv*` components). Each block registers itself with the bridge (through the adapters or `useHvAgent`), so what the
  agent sees is what the catalog renders, and there is one action registry for the screen, with confirmation tiers:
  read-only actions run, ordinary writes go through `allow`, and the ones that matter carry `confirm`.
- **Bridges.** For product, one bridge per page, owned by the App Shell (one `HvAgentProvider`; every view's nodes
  register into it, and the shell's `allow` applies per-user permissions). For the POC, one bridge per plugin.
- **Transport.** Now, the plugin's own LLM tool loop: it offers `hvAgentTools` to its model and answers each tool call
  with `callHvAgentTool`, no browser support needed. Later, WebMCP: `registerHvAgentTools` hands the same three tools
  to the browser's agent where the browser has it. An MCP server can relay to the page the same way.

## Demo

`packages/agent/demo`: a Users screen (search, role filter, table with selection and pagination, a confirm-gated
Deactivate) with an agent-activity panel from the history. `demo/webmcp-shim.ts` installs a stand-in
`navigator.modelContext` when the browser has none, and exposes `window.webmcpHost` to list and call the tools.

```sh
npm run demo -w packages/agent                       # open the printed URL
npm run demo:shots -w packages/agent -- <output dir> # Playwright drives it over WebMCP
```

The script calls `ui_snapshot`, filters by role, searches, selects two rows, tries a denied, an unknown, a label in
place of an id and an invalid act, then presses Deactivate twice: the person cancels the first, approves the second.
It writes `snapshot.json`, `transcript.json` and four screenshots (`03-confirm-dialog.png` is the dialog) to the
output dir, by default `hv-agent-demo` in the system's temp dir; nothing is written to the repo.

## Limitations

- **WebMCP availability.** `modelContext` is a proposal behind flags or origin trials in Chromium-based browsers; the API
  shape still moves (where it lives, `registerTool` vs `provideContext`, result format). Until it ships, use
  `callHvAgentTool` over your own transport.
- **Prototype.** No undo; no batching of steps in one call (ui-sdk's `act` takes several); no "behind a closed tab"
  search; history isn't persisted; the dialog isn't localized.
- **Waiting for React.** `act` waits a few tasks after `run` for React to commit. An update that takes longer (data
  fetched after the change) isn't in the next snapshot yet; the agent should check the state it expects.
- **Nested acts** are refused when `run` calls `act` synchronously; one that calls it after an `await` waits behind the
  current act until `timeout`.
- **Explicit registration.** Only components wrapped or registered are visible. That is the point (nothing implicit),
  but it means adoption work: adapters for more Hv components, or opt-in registration inside core components later.
- **Row-level actions** (a menu on one row) need the app to register nodes per row or a table action that takes a row.

## Where it could go

- **Core.** Once the API settles, Hv components could take an `agent` prop (or register when inside a provider) so apps
  get nodes without wrappers.
- **MCP servers.** `hvAgentTools` and `callHvAgentTool` are transport-neutral; a server can relay MCP tool calls to the
  page over a WebSocket and return the same JSON.

## Development

```sh
npm test -w packages/agent -- --run   # vitest: registry, snapshot, act, permissions, confirmation, tools, adapters
npm run build -w packages/agent
```
