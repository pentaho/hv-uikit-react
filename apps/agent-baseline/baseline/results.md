# HVUIKIT-7482 — baseline, first run

One generation per cell. The model is not the same across arms, which the
comparison below has to be read against:

| Arm               | Recorded   | Model         |
| ----------------- | ---------- | ------------- |
| 1 · no context    | 2026-09-23 | Claude Sonnet |
| 2 · dense context | 2026-09-23 | Claude Sonnet |
| 3 · lookup        | 2026-09-25 | Claude Opus 5 |

Scored with `npm run spike:score`; raw output kept under `runs/` so the numbers
can be re-checked.

## Result

| Scenario              | arm 1 · no context | arm 2 · dense context | arm 3 · lookup |
| --------------------- | ------------------ | --------------------- | -------------- |
| 1 · form panel        | 1                  | 0                     | 0              |
| 2 · responsive layout | 10                 | 0                     | 0              |
| 6 · migration         | 3                  | 0                     | 0              |
| **total**             | **14**             | **0**                 | **0**          |

Arm 3 was recorded on 2026-09-25, in three separate fresh sessions — one per
scenario, so none could learn from another. None was told the CLI existed.

By category:

| Category      | arm 1 | arm 2 |
| ------------- | ----- | ----- |
| `stale-api`   | 14    | 0     |
| `raw-element` | 0     | 0     |
| `raw-color`   | 0     | 0     |
| `raw-spacing` | 0     | 0     |
| `dead-class`  | 0     | 0     |
| `unsupported` | 0     | 0     |

## What the numbers say

**Every finding was `stale-api`.** Not one `raw-element`, `raw-color`,
`raw-spacing` or `dead-class`. The `dead-class` row was added after the run and
filled by re-scoring the same files, not left blank — the recorded output is on
disk, so the number is measured rather than assumed. Without any context the agent still reached for `HvGrid` and
`HvButton` rather than `<div>` and `<button>`, and still used tokens rather than
hex. What it got wrong was the _version_: `@hitachivantara/*` imports, and the
`xs`/`sm` breakpoint props that v7 removed.

That distinction is the point of separating the categories, and it reframes the
problem. The agent does not lack knowledge of the UI Kit — it has **v6**
knowledge from training data, stated confidently. Component descriptions address
missing context; this baseline is dominated by _wrong_ context, which is what the
migration guide and the `decisions` blocks in the doc files address.

**The migration scenario is the clearest case.** Asked to update a v6 snippet,
arm 1 dropped `item` and `zeroMinWidth` but kept the `@hitachivantara` import and
the `xs`/`sm` props — a partial migration that compiles against the wrong scope.
Arm 2 produced the correct result including `zeroMinWidth` → `style={{ minWidth: 0 }}`.

## Limits — read before quoting the numbers

- **n = 1 per cell.** Three scenarios, one generation each. A starting point,
  not a measurement. Repeat runs will vary.
- **Arm 3 ran on a different, stronger model than arms 1 and 2**, so the three
  are not a series. A stronger model needs less help, which makes this the
  configuration where context matters least and a zero there the weakest
  evidence available. The row is recorded, not thrown away — it just cannot be
  read against the other two.

  Which model to use is a consumer's decision, not this harness's. What the
  harness owes is the record: the model sits beside the date, and a comparison
  stays inside one.

- **Arm 2's context contained the answers.** The dense block for `HvGrid` states
  the `size` migration and the removed `zeroMinWidth` explicitly. Scoring 0 shows
  the agent _uses_ supplied context; it does not show it would generalise to
  components whose doc files say less.
- **The scorer only sees what it has rules for.** It does not judge whether the
  result is good UI, only whether it stayed on-system and on-version.
- **The demo app was empty.** No existing code to imitate, so this run is cleaner
  than a real repository. Real code in this repository scores
  `apps/default-app` 19 and `apps/app` 3. `apps/agent-baseline` now supplies
  a product surface to write into; these numbers predate it and should not be
  compared against runs taken there.
- **The total counts occurrences, and ranks the arms wrongly.** Arm 1 scores
  14 across 8 distinct problems: the responsive layout alone contributes 10
  occurrences of 4 mistakes, the same v6 breakpoint props on three identical
  columns. Worse, scenario 1 arm 1 scores **1** and does not render at all,
  while scenario 2 arm 1 scores **10** and renders — the metric puts the broken
  output ahead of the working one. The viewer now shows distinct problems with
  the occurrence count beside them; the scorer still totals occurrences, which
  is what the numbers above are.
- **Every finding the experiment has ever produced is `stale-api`.** Five of the
  six categories have never fired in a recorded run, and the two scenarios that
  would exercise them — status colours and the icon toolbar — are among the four
  nobody has run. What has been measured so far is the model working from a v6
  memory, which is the thing component descriptions are _not_ claimed to fix.
- **A finding is not a failure, and the count hides which is which.** Rendered in
  `apps/agent-baseline`, scenario 1 arm 1 does not appear at all — it imports
  `HvTextField`, which v7 removed — while scenario 2 arm 1 renders with its
  columns wrapped, because v7 ignores `xs`/`sm`/`md` silently. One finding and ten
  findings are both totals; only one of those two outputs is recoverable.

## Arm 3: what it chose to do

Arm 3 asks whether an agent _chooses_ to look something up. Each session was
given the task and nothing else; `AGENTS.md` sits at the repo root, where it
points at `uikit-cli`.

| Scenario              | Called `uikit-cli`?          | What it consulted instead                                             |
| --------------------- | ---------------------------- | --------------------------------------------------------------------- |
| 1 · form panel        | **yes** — 7 `describe` calls | also the `uikit-design` skill, source                                 |
| 2 · responsive layout | no                           | `uikit-design` skill, `Grid.tsx`, the style tokens, the UnoCSS preset |
| 6 · migration         | no                           | `migration.md`, `Grid.tsx`                                            |

**One of three reached for the CLI.** The one that did also ran
`uikit-cli validate` on its own output, unprompted, which nothing asked it to do.

The two that did not each had a closer answer to hand. For a version change, the
migration guide is the obvious target and it was right there. For layout, reading
`Grid.tsx` and the token files answered something the description did not carry:
`HvGrid`'s string spacings are breakpoint lookups, not space tokens, so
`spacing="md"` is 32px where the task asked for 24.

### The transcripts were worth more than the scores

Every source file an agent opened names something the description was missing,
and following them turned up two gaps — one narrow, one systemic.

`Grid.doc.ts` now carries the gutter fact, so the layout question is answerable
without opening `Grid.tsx`.

The larger one came from the session that _did_ use the CLI: it called `describe`
seven times and then read `Select.tsx` anyway, grepping for `HvSelectOnChange`.
The description had no `onChange` — and neither did 25 of the 27 components that
declare one. A `NOISE` pattern in the renderer dropped everything matching
`on[A-Z]`, which was meant to strip the DOM handlers React's types drag in. The
parser already did that job, so the pattern was removing only what components
declare. All 27 describe it now; 109 handlers across 46 components; `HvGrid` and
`HvButton` still surface none.

Neither gap was visible in the scores. All three arms scored 0.

**This is the caveat that matters: all three read repository source.** A product
team installs the tarball, which is `dist` and nothing else. In a consumer, two
of these three routes do not exist — the source is not there to read, and
`migration.md` ships as a docs site rather than a file in the tree. So this
measures what an agent does _in this repository_, and the result does not carry
over unchanged to the condition the CLI was built for.

What it does establish: an agent given the task and left alone will find an
answer, and will prefer the nearest one. `describe` was the nearest answer once
out of three.

## The consumer experiment — 2026-09-28

The arms above run inside this repository, where the component source is on
disk. A product team installs the tarball. To ask whether the context is worth
anything _there_, eight sessions ran in a project outside the monorepo with
`@pentaho/uikit-react-core@7.0.0` installed from npm.

**Control** was not "no context": it was the published package — prop types and
1,586 lines of JSDoc — plus `tsc`. **Treatment** was identical plus a working
`uikit-cli`, named in the prompt, so the measurement is of the content rather
than of discovery. Model held constant across every cell.

| Scenario           | Control       | Treatment     | Same answer? |
| ------------------ | ------------- | ------------- | ------------ |
| component choice   | 48.2k / 16    | 39.5k / 14    | yes          |
| async drawer close | 50.2k / 26    | 46.1k / 29    | yes          |
| nested cards       | 58.1k / 31    | 42.7k / 19    | yes          |
| utility classes    | 53.6k / 22    | 46.9k / 21    | yes          |
| **total**          | **210k / 95** | **175k / 83** | **4 of 4**   |

**Zero correctness differences. 17% fewer tokens.** The contract made the work
cheaper, not better.

The premise it overturned: a consumer is not without source. `dist` ships 404
unminified modules, and `BREAKPOINT_GUTTERS` — the fact this repository added to
`Grid.doc.ts` as contract-only — is a literal in `Grid.js`. Both conditions read
compiled source; both found an unreported `HvDrawer` bug where caller
`slotProps` overwrites the internal backdrop styling.

On the utility scenario neither agent trusted any source, including the
contract: both instantiated the UnoCSS generator and verified every class emits
CSS. The control found more traps that way than the treatment did, including
`size-xs` resolving to a 320px square and `max-w-xs` to `max-width: 0`.

**What this supports.** For a strong model with a readable `dist` and budget to
explore, the contract is worth roughly a sixth of the budget.

**What it does not.** That it changes what gets written — on four scenarios
chosen as its strongest cases, it did not.

**Untested.** A weaker model that cannot infer from compiled source; a tight
budget that will not spend 26 tool calls; and a minified `dist`, which would
close the source route and leave the contract as the only path.

Limits: n = 1 per cell, one model, and the conditions shared a directory, so by
the third scenario the control was citing its own earlier output as house style.

## What only the browser saw — 2026-09-29

### The defect that started it

The first `spike:render` run reported six contrast findings. Chasing them found
a defect nothing else had:

```tsx
<HvCard bgcolor="atmo1">   // a v6 token name, in v7
```

`atmo1` does not exist in v7. It type-checks anyway, because `bgcolor` is
`"sema0" | HvColorAny` and `HvColorAny` is `HvColor | Property.Color` — csstype's
`Property.Color` widens to `string`, so any word is assignable. `getColor` looks
the name up, misses, and passes it through. The browser receives
`--bg-color: atmo1`, cannot parse it as a colour, and drops the declaration. The
card computed `rgba(0, 0, 0, 0)`: fully transparent, sitting on `bgPage`, which
is what put its labels at 4.34:1.

Every static layer was silent, each for its own reason. `tsc` accepts the value
because the type admits `string`. `oxlint` sees a string literal. `validate`
reads class names, and this is a prop value. The scorer counts off-system
patterns, and a token name is the on-system pattern.

### Then the instrument was pointed at itself

Reviewing that work produced more findings than the work did.

**The hand-rolled contrast check was wrong three ways.** Compared against
`axe-core` — already in this repository, under `@storybook/addon-a11y` — on the
same fixtures: 19px bold at 3.5:1 was reported, though WCAG counts >=18.66px bold
as large text and the bar is 3:1; `rgba(0, 0, 0, 0.35)` on white was missed,
because alpha has to be composited before the ratio means anything; and text over
a background image was called a definite failure, where axe files it under
`incomplete` because the answer cannot be computed. Each is a detail of the
specification rather than an error in the arithmetic, which is the argument
against writing it by hand at all. It now delegates, and those three cases are
fixtures.

axe immediately found what the hand-rolled version never looked for: no `h1` on
any screen, and `HvTypography variant="title2"` — which maps to `h2` — putting
every KPI _number_ into the document outline. A screen reader user navigating by
heading landed on "5".

**`no-effect` had a false positive of its own.** It tested `borderTopWidth`, so
`border-b-1` — three correct headers in this app — read as painting nothing.
Both that and the gradient case are fixtures now.

**Three of the four screens had never been checked.** `section` was `useState`,
so every URL rendered Overview: `spike:render .../review` checked Overview and
reported it clean. The section moved into the URL hash, and the screens that had
been unreachable produced twelve findings immediately.

**The review screen was measuring two things at once.** It renders recorded arm
output inside the viewer's chrome, so a whole-page run mixes defects in the
instrument with defects in the specimen. `--scope` separates them: 5 findings
unscoped, 1 when narrowed to a single arm panel — a `heading-order` violation
inside `arm3-lookup/1-form-panel.tsx`.

That last one matters beyond the tooling. It is a real defect in recorded agent
output that `tsc`, `validate` and the scorer all pass, which makes the rendered
page the only layer that scores it.

### Two findings that belong to the library, not to this app

Both measured, neither fixed here — changing a semantic colour is a design
system decision, not a spike's.

| What                                            | Measured                          | Bar   |
| ----------------------------------------------- | --------------------------------- | ----- |
| `HvTag color="warning"` label                   | amber-600 on amber-50, **3.07:1** | 4.5:1 |
| `HvButton variant="subtle"` with `aria-current` | **4.23:1**                        | 4.5:1 |

And the constraint behind several findings in this app: `textSubtle` is
slate[500], `bgPage` is slate[100], `bgContainer` is slate[50]. That is 4.34:1
on the page background and 4.55:1 on a container — so `textSubtle` clears AA on
a container and cannot clear it on the page. There are 42 usages repo-wide.

### What this does not show

Every screen here is static. Nothing behind a hover, a focus ring, an open
overlay, or a loading state is checked, and `networkidle` is a proxy for "ready"
rather than a guarantee. The clean runs mean these four screens at one viewport,
in their initial state.

## Reproducing

The recorded runs are in `runs/`, so the numbers above can be re-checked without
generating anything:

```bash
npm run spike:score apps/agent-baseline/baseline/runs/<arm>
```

Taking a fresh run is a different exercise — see [`scenarios.md`](scenarios.md).
