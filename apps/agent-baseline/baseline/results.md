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
- **Arm 3 ran on a different, stronger model than arms 1 and 2.** Its zero is
  therefore not comparable to theirs: a stronger model needs less help, so this
  is the configuration in which context matters least, and a zero there is the
  weakest evidence the harness can produce. Arm 3 has to be re-run on the model
  arms 1 and 2 used before the three can be read as a series.

  This also sets a rule the harness did not have: **the model is part of the
  condition.** An arm that changes it is measuring something else, and the model
  belongs in the record beside the date rather than in a sentence at the top.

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

## Reproducing

The recorded runs are in `runs/`, so the numbers above can be re-checked without
generating anything:

```bash
npm run spike:score apps/agent-baseline/baseline/runs/<arm>
```

Taking a fresh run is a different exercise — see [`scenarios.md`](scenarios.md).
