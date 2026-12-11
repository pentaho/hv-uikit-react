# @pentaho/uikit-react-agent (prototype)

Lets an AI agent see and operate UI Kit (`Hv*`) screens: components register agent-visible **nodes** with a role, a
label, a state snapshot and named **actions**; a **bridge** answers `snapshot`, `query` and `act` over them; actions that
need a person wait for one in a UI Kit dialog; and the three calls are offered to a browser's agent as **WebMCP** tools.

**Status: prototype.** Private, version `0.0.0`, not published. React 18 compatible (peer `react >=18`), no
dependencies beyond the UI Kit core (as a peer). The API will change.

## Why

Agents that drive web apps read the DOM or screenshots and click what they find: brittle, and anything clickable is
fair game. Here the app says what an agent may do, and the agent can do only that: registered actions on nodes it names
by id, with checked input; a person approves the ones marked `confirm`; an app-level `allow` sees every request; and a
history records each one, secrets redacted. It follows the agent layer of Vercel Labs' ui-sdk (`snapshot` / `act` /
`query`, `allow`, `data-agent-confirm`, `registerTools()`), made for the UI Kit and React 18, with components
registering explicitly.

## Quick start

```tsx
const bridge = createHvAgentBridge(); // once, outside render

function App() {
  useEffect(() => registerHvAgentTools(bridge), []); // WebMCP where the browser has it
  return (
    <HvAgentProvider bridge={bridge}>
      <HvAgentSearchInput
        agent={{ id: "user-search" }}
        aria-label="Search users"
        onChange={search}
      />
      <HvAgentButton
        agent={{
          id: "deactivate",
          confirm: "They lose access until an admin reactivates them.",
        }}
        onClick={deactivateSelected}
      >
        Deactivate
      </HvAgentButton>
    </HvAgentProvider>
  );
}
```

An agent calls `ui_snapshot` to see the nodes, then `ui_act` with
`{ "id": "user-search", "action": "setValue", "input": { "value": "ana" } }`; `{ "id": "deactivate", "action": "press" }`
waits for the person in the confirmation dialog. The [demo](#demo) adds a table through `useHvAgentTable`.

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

Who asks the person: the bridge's `confirm(request)` option when given (any UI, returning `Promise<boolean>`);
otherwise `HvAgentConfirmDialog`, which `HvAgentProvider` renders (`confirmDialog={false}` to opt out): an `HvDialog`
asking the action as a question, tagged "Requested by an agent", with the sentence, the target, the agent and its
input, Cancel focused first. It takes `classes` (`agentConfirmDialogClasses`), `className` and theme defaults. With
neither, the act fails as `cancelled`.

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

Beyond what the sections above describe (ids only, schema-checked input, confirmation re-checked after the answer,
secrets redacted, one act at a time):

- Nothing is read from the DOM except the marks around a node's own element, and there is no "click this selector"
  path. Input must be plain JSON: finite numbers, own properties only, `__proto__`, `constructor` and `prototype`
  refused; `run` gets a copy rebuilt from the declared properties.
- An `allow` that returns `true` never answers for the person: confirmation is a separate, later step.
- Snapshot and tool results hold page content, which can include text users typed: data, not instructions (the tool
  descriptions say so to the host). Leave secrets and personal data the agent doesn't need out of `state`.
- The history is in memory only; persist it yourself (subscribe and forward) for an audit trail. WebMCP itself (who
  the browser's agent is, what it shares with its model) is outside this package.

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

- **WebMCP** is a proposal behind flags in Chromium-based browsers, and its shape still moves; until it ships, use
  `callHvAgentTool` over your own transport (the app's own model loop, or an MCP server relaying to the page).
- **Prototype:** no undo, no batched steps, history not persisted, the dialog not localized.
- `act` waits a few tasks for React to commit; data fetched after the change may not be in the next snapshot yet.
- A `run` that calls `act` after an `await` waits behind the current act until `timeout`.
- Only registered components are visible: more adapters, or an `agent` prop on core components once the API settles.
  Row-level actions need nodes per row, or a table action that takes a row.

## Development

```sh
npm test -w packages/agent -- --run   # vitest: registry, snapshot, act, permissions, confirmation, tools, adapters
npm run build -w packages/agent
```
