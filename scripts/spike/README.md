# Agent-context spike

Research scaffolding for HVUIKIT-7481 and HVUIKIT-7482. Everything here is
deletable: the parts intended to survive already live in their real homes.

## Where things are

| Lives here (spike, deletable)                            | Lives in the repo proper (durable)                          |
| -------------------------------------------------------- | ----------------------------------------------------------- |
| `describe.ts` — extract props, classes, tokens, examples | `packages/core/src/types/doc.ts` — the doc schema           |
| `render.ts` — turn that into agent-facing markdown       | `packages/core/src/*/<C>.doc.ts` — authored guidance        |
| `build-index.ts` — generate the shippable index          | `packages/cli/src/describe.js` — the `describe` command     |
| `spike.test.ts` — Tier 1 checks                          | `packages/cli/src/validate.js` — the `validate` command     |
| `memory/` — retrievability test over the decision corpus | `apps/agent-baseline` — the 7482 app, scorer, runs, results |

The split is deliberate. If the approach is adopted, only `build-index.ts` needs
a new home — it becomes a build step in `packages/cli`, since that is where its
output already goes. The rest is research and can be dropped.

Everything the HVUIKIT-7482 measurement needs — the scorer, the recorded runs,
the scenario definitions and the results — lives with the app that runs it, in
`apps/agent-baseline`. It has to be a workspace app to resolve `@pentaho/*`, so
it cannot live here; it is private, has no `build` script, and CI names the apps
it builds, so nothing picks it up. What stays here is the pipeline that feeds the
CLI, which the app does not use.

## Commands

```bash
npm run spike:describe            # build the index into packages/cli/src/descriptions
npm run spike:test                # Tier 1 checks (needs the index)
npm run spike:score <path>        # count off-system findings in generated code
npx uikit-cli describe <C>        # what an agent actually calls
npx uikit-cli describe <C> --dense
npx uikit-cli init --agents       # bundle the context into a consuming project
npx uikit-cli validate <paths>    # prop values vs the types, classes vs the UnoCSS config
npm run dev -w apps/agent-baseline  # the target app, and each arm beside its score
```

The index is generated, gitignored, and must be built before the CLI or the tests
will work.

## Reading order

1. [`DECISIONS.md`](DECISIONS.md) — the seven 7481 decisions, with trade-offs and risks. Start here.
2. [`agent-baseline/baseline/scenarios.md`](../../apps/agent-baseline/baseline/scenarios.md) — how a 7482 run is set up.
3. [`agent-baseline/baseline/results.md`](../../apps/agent-baseline/baseline/results.md) — the first run, with its limits beside the numbers.
4. [`memory/results.md`](memory/results.md) — whether existing decision memory is retrievable at all.

## What this does not show

The baseline compares generated code against a scorer. It does not show whether
the guidance is _good_, only whether the output stayed on-system and on-version.
Coverage is 24 of 78 components; scenarios touching the rest measure the model
rather than the context.
