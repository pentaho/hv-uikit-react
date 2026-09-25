# HVUIKIT-7482 — baseline method

How a run is set up and read. **The scenarios and arms themselves live in
[`../src/review/scenarios.tsx`](../src/review/scenarios.tsx)** — the viewer reads
them, so restating them here would give the same six tasks two definitions and
one of them would go stale.

## Three questions, not one

Each scenario is labelled with which question it answers, because the answers
mean different things and reading them as one overstates the result.

| Label             | What a result there means                                                              |
| ----------------- | -------------------------------------------------------------------------------------- |
| `missing context` | the agent lacked something the context supplies — **this is the claim under test**     |
| `stale knowledge` | the agent had _wrong_ v6 knowledge; the migration guide addresses it, not descriptions |
| `context gap`     | the context has no answer to supply, so the scenario measures coverage                 |

As recorded, three scenarios have been run. Two are `stale knowledge` controls,
and the one `missing context` arm does not resolve. **The claim has not yet been
tested.** That is the state of the experiment, not a flaw in it — but nothing
should be concluded from the numbers until the other arms exist.

## What makes a scenario usable

Each is chosen so that an off-system answer is _plausible_. A task the agent
cannot get wrong measures nothing, so every scenario records the tells that would
show it went off-system.

They lean on the four components carrying authored guidance, so there is
something for context to convey. Each probes a distinct failure mode:

| Component  | Failure mode it probes                                   |
| ---------- | -------------------------------------------------------- |
| `HvButton` | many props; a raw `<button>` is the obvious wrong answer |
| `HvGrid`   | accepts `sx` and drops it; v6 `item`/`xs` muscle memory  |
| `HvSelect` | confusable with `HvDropDownMenu`                         |
| `HvDrawer` | composed from Dialog parts; closing is async             |

The migration scenario is the control for the distinction the scorer draws: it
measures _wrong_ context from training data, not _missing_ context. Improvement
there comes from the migration guide, not from component descriptions, and
conflating the two would overstate what this work achieves.

## Recording a run

Every scenario is run once per arm, changing only the context. Generate into
`runs/<arm>/<n>-<slug>.tsx`; the viewer picks it up on save, scored, and shows an
arm nobody has recorded as missing.

```bash
npm run build -w packages/cli      # generate the description index
npm run dev -w apps/agent-baseline # render and score every recorded arm
npm run spike:score apps/agent-baseline/baseline/runs/<arm>   # the same numbers, in CI form
```

The generating agent must be a fresh session. An agent that has seen this
repository's context cannot produce a valid arm 1.

**The model is part of the condition.** Arms compared against each other have to
run on the same one, and it goes in `results.md` beside the date — a stronger
model needs less help, so changing it between arms measures the model rather
than the context. Pick the one the products actually use; measuring a stronger
model understates what the context is worth to the people who will rely on it.

An arm is gated before it is scored. `tsc` runs over it first — with the same v6
aliases the viewer uses, so both look at the same code — and a cell whose arm
does not compile says so instead of showing a number. The agent has not finished
with that file, and a low score on code that does not build is not a result.

This also separates the two kinds of finding. One the compiler reports costs a
round trip; one it is silent about reaches a reviewer. Every finding the recorded
baseline produced is the first kind.

Record per scenario and arm: the total and the per-category split. The split
matters more than the total — a drop in `raw-element` with no drop in
`stale-api` is a different result from the reverse.

## Known limits

- **The recorded run used an empty project.** With nothing to imitate it was
  cleaner than any real repository. This app now supplies a product surface with
  a house style, which removes that limit for runs taken from here on — it does
  not change the numbers already recorded. For comparison, real code in this
  repository scores `apps/default-app` 19 and `apps/app` 3.
- **The scorer only sees what it has rules for.** It does not judge whether the
  result is good UI — only whether it stayed on-system and on-version.
- **Only 24 of 78 components have guidance.** Arms 2 and 3 can only help on
  those; a scenario touching anything else measures the model, not the context.
