# Agent tooling for the HV UI Kit

How coding agents and designers build Pentaho UI from the UI Kit itself: what exists, how each part works, and how the
parts compose from a plain request to a packaged Pentaho plugin.

**Status.** Everything here works in this repository and is covered by tests and end-to-end checks.
`@pentaho/uikit-tools` and this version of `@pentaho/uikit-cli` are held as `private` until they're released together
([Not done yet](#not-done-yet)). A plugin an agent built from a plain request has run on a local Pentaho 11.1 server,
after an adaptation step outside the CLI. Agents write to Figma through Figma's MCP, proven on a branch of the Pentaho
UI library; keeping the library in sync from CI is on hold.

## The principle

The UI Kit is the single source of truth. Agents and the Figma library don't get a copy of the design system; they read
it from the UI Kit version a project installs, so when the UI Kit changes, what they build with changes with it.

- **Code owns** components, their contracts and props, the tokens, and the design guidance (notes and rules).
- **Agents look things up** before writing, through one CLI that is also an MCP server, and their output is checked by
  the same design rules, as lint.
- **Figma is generated** from code (variables, text styles, documentation pages, Code Connect), written into a file by
  an agent through Figma's MCP. For now the code wins; keeping a designer's edits as proposals is the two-way sync, later.
- **People review.** Every run hands over screenshots of every state and a plain note of what the agent assumed.

```mermaid
flowchart LR
  subgraph Source["UI Kit source (packages/core, packages/styles)"]
    C[Components + contract tags] --> M[component-metadata.json]
    N[Design notes, Component.md] --> M
    T[DTCG tokens + notes]
  end
  subgraph Access["@pentaho/uikit-tools"]
    L[Lookups: components, info, tokens, rules]
    R[Lint: uikit/* rules]
    I[init: AGENTS.md, skills, hook]
  end
  subgraph Build["@pentaho/uikit-cli"]
    CR[create: app, vite, plugin]
    PK[package: plugin zip]
  end
  subgraph Figma["packages/figma"]
    G[generate: figma-sync.json, Code Connect]
    A[build: agent scripts]
  end
  M --> L
  T --> L
  M --> G
  T --> G
  L --> Agent((Coding agent))
  R --> Agent
  I --> Agent
  Agent --> CR --> PK
  G --> A --> Lib[(Pentaho UI library)]
```

## What exists

| Path                                         | Package                     | Published      | What it is                                                                                    |
| -------------------------------------------- | --------------------------- | -------------- | --------------------------------------------------------------------------------------------- |
| `packages/core/src/**/<Component>.md`        | `@pentaho/uikit-react-core` | next release   | Design notes: when to use, what the consumer provides, spec, don'ts                           |
| `packages/core/scripts/extract-contracts.js` | (build step)                | output ships   | Merges contract tags, notes and TS props into `dist/component-metadata.json`                  |
| `packages/core/src/utils/componentColors.ts` | (internal)                  | no             | Component colors that aren't theme tokens (Avatar, input fill), read by styles and Figma sync |
| `packages/styles` tokens                     | `@pentaho/uikit-styles`     | next release   | DTCG tokens (`tokens/*.tokens.json`) with notes on what each token is for                     |
| `packages/tools`                             | `@pentaho/uikit-tools`      | held (private) | Lookups, MCP server, lint plugin, `init`, rules and agent skills                              |
| `packages/cli`                               | `@pentaho/uikit-cli`        | 7.0.x, older   | `create`, `package` and `shots`; this TypeScript version is held (private)                    |
| `templates/{app,vite,plugin}`                | (copied by the CLI)         | inside the CLI | Project templates, each with `AGENTS.md`                                                      |
| `packages/config`                            | `@pentaho/uikit-config`     | yes            | Shared TypeScript and Prettier config the templates extend                                    |
| `packages/figma`                             | `@pentaho/uikit-figma`      | private        | Figma sync file, Code Connect, agent scripts for variables, text styles and pages             |
| `packages/cli/evals`                         | (repo only)                 | no             | A/B evals: an agent on a task with and without the tooling                                    |

## How each capability works

Each package's README holds the details; this is what each part does and where to read more.

1. **Design context from code.** Components carry contract JSDoc tags (`@variantSemantics`, `@stateRules`, `@a11y`;
   `.github/instructions/component-contracts.instructions.md`) and a design note beside them. The core build
   (`extract-contracts.js`) merges both with the TypeScript props into `dist/component-metadata.json`, and fails on a
   note that breaks the expected sections. Tokens ship as DTCG JSON from `@pentaho/uikit-styles`, each with a note on
   its use. Rules live in `packages/tools/rules/*.md`; notes cite lint rules by id, and a test fails on one that
   doesn't exist.
2. **Lookups and MCP** (`uikit-tools components | info | tokens | rules | rule`, `uikit-tools mcp`): answers read from
   the installed UI Kit, so they match its version. [packages/tools](../packages/tools/README.md#commands)
3. **Design rules as lint** (`uikit/*`, under oxlint or ESLint; `uikit-tools lint` works in any project).
   [packages/tools](../packages/tools/README.md#lint)
4. **Agent setup** (`uikit-tools init`): `AGENTS.md`, the rules, a stop hook that lints before the agent finishes, the
   plugin skills, and with `--mcp` or `--figma` the MCP config or the Figma skills. Re-run it after an upgrade to
   refresh the skills. [packages/tools](../packages/tools/README.md#set-up-an-app)
5. **Skills**, loaded on demand:

   | Skill                    | Entry point                    | Output                                                                       |
   | ------------------------ | ------------------------------ | ---------------------------------------------------------------------------- |
   | `pentaho-plugin`         | A request, or approved screens | A plugin from the template: views, sample data, a test per view, screenshots |
   | `pentaho-plugin-package` | A built plugin                 | A checked, zipped plugin and a plain note for the PM                         |
   | `pentaho-figma-screens`  | A request                      | Figma frames built from the Pentaho UI library, every value bound            |
   | `pentaho-figma-review`   | Figma frames                   | A review against the system: components, tokens, content, states, a11y       |

   An approved design wins over the skill's defaults (a toolbar above what it acts on, `HvDialog` for a row's details
   and edits, `ViewLayout` margins).

6. **Scaffolding and packaging** (`uikit-cli create -t app|vite|plugin`, `package`, `shots`): never prompts when given
   a name, so agents and CI can run it. [packages/cli](../packages/cli/README.md)
7. **Figma from code** (`packages/figma`): `generate` writes the sync file and Code Connect templates (CI fails when
   they're stale); `build` writes the scripts an agent runs through Figma's MCP. One way for now: the code wins, and
   CI never writes to Figma. [packages/figma](../packages/figma/README.md)
8. **Evals** (`packages/cli/evals`): an agent on a task with and without the tooling, gated by the plugin's own
   checks, graded blind on screenshots. [packages/cli/evals](../packages/cli/evals/README.md)

## How they compose

The capabilities are independent and share one source, so any entry point leads to the same outputs.

| Entry point             | Path                                                                                       |
| ----------------------- | ------------------------------------------------------------------------------------------ |
| A plain request         | `pentaho-plugin` → lookups → `create -t plugin` → views → lint and checks → `package`      |
| Approved screens        | Same, with the frames as the spec (they win over defaults)                                 |
| A request, design first | `pentaho-figma-screens` → `pentaho-figma-review` → designer approves → as above            |
| A UI Kit change         | `generate` → the Figma sync file and Code Connect → designers start from what can be built |

Whatever the entry point, a person reviews the screenshots of every state and the agent's note of what it assumed:
review still catches what no check sees, such as an empty state at the top of an empty page.

## Working on it

```sh
npm run build -w packages/styles -w packages/utils -w packages/shared -w packages/core -w packages/tools -w packages/cli
npm test -w packages/tools -- --run           # tools: lookups, lint, init
npm test -w packages/cli -- --run             # cli: create, package, shots, evals
npm run test:apps -w packages/cli             # each template's app: format, types, lint, build, tests
npm test -w packages/figma -- --run           # figma: sync, pages, agent data, Code Connect
npm run generate -w packages/figma -- --check # generated Figma files are current
npm run test:e2e -w packages/tools            # packed tools in a fresh project
npm run test:e2e -w packages/cli              # packed CLI: every template, dev, package
npm run build -w packages/figma               # the agent scripts (packages/figma/README.md)
packages/cli/evals/setup.sh && packages/cli/evals/batch.sh users  # agent evals: packages/cli/evals/README.md
```

The user-facing guides are in `apps/docs`: Working with AI, Pentaho plugins, and From request to plugin.

## Not done yet

To release:

- Merge each piece into `feat/uikit-agent-tooling`, the branch the agent tooling collects on.
- Release `@pentaho/uikit-tools` and the TypeScript `@pentaho/uikit-cli` together, on purpose: both are `private` so
  the scheduled release skips them (the CLI's templates depend on uikit-tools); unmark both, and release the CLI as a
  major (its Node range narrowed). In the same release, raise uikit-tools' peer ranges to the first
  `@pentaho/uikit-react-core` and `@pentaho/uikit-styles` that ship the component metadata and the DTCG tokens
  (7.1.0 if nothing else is released first; 7.0.1 and 7.0.0 on npm have neither). It can't be raised before: the
  workspace's own versions would no longer satisfy it. Publish it above `1.0.0`: an older `1.0.0` snapshot sits
  in the proof-of-concept plugins' local registry.

On hold:

- Keeping the Pentaho UI library in sync: applying the sync and publishing Code Connect on the real library (with the
  design team's agreement), running it from CI on each UI Kit release, and turning designers' edits into proposals to
  code. Until then an agent writes to a Figma file through Figma's MCP.
- Starting a plugin directly from approved Figma frames, through published Code Connect.
- More evals: the three tasks ran 3 times per arm, enough for now. Later, more runs, a person checking the grader,
  and held-out tasks written by others.
- The 11.1 adaptation in `uikit-cli package` (or a server that maps the `@pentaho/*` names), so its zip loads as it is.
- A real request on a Pentaho server with a designer and a PM.
