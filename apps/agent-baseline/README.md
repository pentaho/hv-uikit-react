# agent-baseline

The target an agent writes into during an HVUIKIT-7482 run, and the viewer that
renders each arm beside its score.

```bash
npm run dev -w agent-baseline
```

`-w` takes the workspace _name_, not its path, so that line works from the repo
root and from this directory alike. `-w apps/agent-baseline` resolves relative
to the current directory and fails from inside the app it names.

```bash

```

## Why it has a product in it

The first baseline ran against an empty project, and [`baseline/results.md`](baseline/results.md) records
that as a limit: with no existing code to imitate, the run was cleaner than any
real repository. Product code is not a blank page — it has a house style, and an
agent copies what it finds.

So this app is a small but real console: an `HvHeader` and an
`HvVerticalNavigation` around a KPI overview, a filterable table, and a settings
form. It uses utility classes and theme tokens
throughout, never literal colours or spacing. That is the style an agent writing
into `src/product/` has to pick up on, and the thing a scenario can now be wrong
about.

It is deliberately not a showcase of every component. It is the amount of UI
needed for "write a form panel that fits this app" to be a real instruction.

Whether it holds to its own rules is checkable, not asserted:

```bash
npm run spike:score apps/agent-baseline/src        # 0 off-system findings
npx uikit-cli validate apps/agent-baseline/src     # no invalid props, no dead classes
npm run test -w agent-baseline                # the checkers' own calibration
npm run test:ui -w agent-baseline             # the same, in a browser

# and what none of those can see — needs `npm run dev` in another shell
npm run spike:render -- http://localhost:5173/#overview
```

Note the `--`: without it npm keeps the flags for itself and the scope is
silently dropped, which looks exactly like a clean run.

### Why not `@pentaho/app-shell-ui`

The shell is built from `HvHeader` and `HvVerticalNavigation` — the same two
components app-shell renders under `navigationMode: "TOP_AND_LEFT"` — rather
than from app-shell itself.

`HvAppShell` composes separately deployed apps, registered by URL, and its
layout needs seven providers around it (router, i18n, helmet, layout,
navigation, shell, theme). This app is a single local page set whose whole job
is to be ordinary code an agent reads and imitates. Hosting it inside a
micro-frontend runtime would make the plumbing the most prominent thing here,
and the plumbing is not what anyone is meant to copy.

A product that genuinely composes remote apps should use app-shell. This is not
one.

### It resolves the UI Kit the way a consumer does

The other apps here resolve `@pentaho/*` to `packages/*/src` through the
`@uikit/source` condition. This one does not.

A product team installs the tarball, and `files` is `["dist"]`: built output and
types, no source, no stories, no `<C>.doc.ts`. An agent working there cannot
read the component it is using. Resolving from source would hand every arm an
advantage no consumer has, and would leave `describe` nothing to add.

It also sets what `describe` is being measured against, because `dist/index.d.ts`
is not empty — it carries prop types and 1,586 lines of JSDoc. What it does not
carry is the examples, the authored guidance, the design tokens, and the
`props.only` narrowing that takes `HvGrid` from 115 props to 13. That difference
is the claim.

**The packages must be built first** — `npm run build`.

## Layout

Everything the 7482 measurement needs is in this app:

| Path                       | What it is                                       |
| -------------------------- | ------------------------------------------------ |
| `src/product/`             | the surface an agent writes into                 |
| `src/review/`              | the viewer, and the scenario and arm definitions |
| `baseline/score.ts`        | the scorer, shared with `npm run spike:score`    |
| `baseline/rules.ts`        | the rendered-page rules both callers share       |
| `baseline/render-check.ts` | the CLI over them, `npm run spike:render`        |
| `baseline/runs/`           | recorded arm outputs                             |
| `baseline/*.md`            | method and results                               |

The component descriptions this app's arms are given come from elsewhere:
`packages/cli` generates them as its build step. Nothing here produces them.

## The rendered page

Three layers read source — `tsc` the types, `validate` the class names, the
scorer the patterns — and all three are blind to what the browser produced.
`bgcolor="atmo1"` passes every one of them and is discarded by the browser,
because `HvColorAny` widens to `string`.

`render-check.ts` is in two halves, and the split is the point:

- **Accessibility is `axe-core`'s**, not ours. It is the canonical WCAG
  implementation, this repository already runs it under
  `@storybook/addon-a11y`, and the hand-rolled contrast check it replaced was
  measurably worse — three proven defects, each a detail of the specification
  rather than an error in the arithmetic. They are fixtures in
  `render-check.test.ts` so the instinct to rewrite it has to delete a failing
  test first.
- **The UI Kit's own silent failures** are ours, because no accessibility tool
  covers them: a token name the browser refuses, a class that paints nothing, a
  control no keyboard reaches, a page that scrolls sideways. Each was checked
  against a full axe run to be sure it is not a reimplementation.

### In the viewer, not only the terminal

The review screen runs the same checks on each arm panel it has already
mounted — `axe-core` plus `baseline/rules.ts` — so a rendered defect appears
beside the scorer's findings instead of in terminal scrollback. Arm 3's
`heading-order` violation shows up there, under an arm whose static score is
zero.

The rules live in `rules.ts` as one self-contained function precisely so the two
callers cannot disagree: `render-check.ts` ships it into a Playwright page,
the viewer calls it directly. It is the same rule the scorer follows.

Two things the viewer has to get right, both found by it being wrong first:
`axe.run` refuses to run concurrently, so the panels queue rather than racing —
un-queued, two of three sat on "Measuring…" forever; and an arm the compiler
rejected is not measured at all, because an arm that does not build has no
rendered output worth judging.

### Scope, when the page contains its own specimens

The review screen renders recorded arm output inside the viewer's chrome, so an
unscoped run mixes two populations — defects in the instrument and defects in
the thing being measured. `--scope` separates them:

```bash
npm run spike:render -- http://localhost:5173/#review                              # 5 findings
npm run spike:render -- http://localhost:5173/#review --scope "section:nth-of-type(3)"  # 1
```

That one is a `heading-order` violation inside `arm3-lookup/1-form-panel.tsx`:
agent output, and therefore data. `tsc`, `validate` and the scorer all pass it.

## Baseline review

`src/review/` opens on a matrix of every scenario against every arm, so the
shape of the experiment — including how much of it is still unrecorded — is
visible before any one cell is. Picking a scenario renders its arms side by
side, each with what the scorer found in it: category, line and detail, not a
count. Ten `stale-api` and ten `raw-element` are the same number and different
problems, and only the detail says which.

The scores come from [`baseline/score.ts`](baseline/score.ts), executed in Node by a
Vite plugin and passed to the browser as `virtual:baseline-scores` — the same
function `npm run spike:score` calls. A second scorer written for the browser
could disagree with the first, and then neither could be trusted.

Runs are read straight off disk from `baseline/runs/<arm>/<n>-<slug>.tsx`,
so an arm nobody has recorded shows as missing rather than as a gap the reader
has to notice on their own.

### What the viewer shows that a number does not

Scenario 1, arm 1 scores one `stale-api` finding — the same weight as any other
single finding. Rendered, it does not appear at all: it imports `HvTextField`,
which v7 removed.

Scenario 2, arm 1 scores ten. Rendered, the three columns wrap to two-then-one,
because `xs`/`sm`/`md` are v6 props that v7 ignores silently.

Neither is visible in the numbers. Both are obvious on screen.

## Recording an arm

Give a fresh agent one scenario with the context for the arm under test, and have
it write the component to `baseline/runs/<arm>/<n>-<slug>.tsx`. The viewer picks
it up on save, scored.

The method — what makes a scenario usable, which components it leans on, and how
to read the result — is in
[`baseline/scenarios.md`](baseline/scenarios.md).

## Two things to know before trusting what you see

**v6-scope imports are aliased.** Arm 1 writes `@hitachivantara/*` from training
data. Vite maps that to the `@pentaho/*` package so the output fails where it
really fails — on a component v7 removed — instead of on a missing package, which
would hide the interesting error behind a boring one. Nothing else is patched:
the code runs as written.

**There is no `build` script, on purpose.** A recorded arm is not guaranteed to
compile, and arm 1 does not. Bundling it is a hard error rather than something an
error boundary can catch, so a `build` script here would put a deliberate failure
into `lerna run build`, which CI runs. In dev the same failure is caught and
displayed.

For the same reason `baseline/runs` and `baseline/fixtures` are excluded from the
root `tsconfig.json`. The rest of this app — `src/` and the scorer — is covered by
`npm run typecheck` as usual; it is only the recorded output that must be allowed
to be wrong, since being wrong is what it records.
