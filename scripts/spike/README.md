# Agent-context spike

Research record for HVUIKIT-7481 and HVUIKIT-7482. The code that came out of it
has moved to the packages that own it; what is left here is the reasoning.

## Where things went

| Was here                   | Lives in                                              |
| -------------------------- | ----------------------------------------------------- |
| `describe.ts`, `render.ts` | `packages/cli/build` — the CLI's build step           |
| `build-index.ts`           | `packages/cli/build/index.ts`, run by `npm run build` |
| `spike.test.ts`            | split across the packages it tested (below)           |
| `baseline/`                | `apps/agent-baseline` — scorer, runs, scenarios       |

The tests moved with the code they cover, so they run in CI rather than only
when somebody remembers:

| Tests                                        | Run by                                |
| -------------------------------------------- | ------------------------------------- |
| `packages/cli/src/cli.test.ts`               | `npm test` (lerna)                    |
| `packages/core/src/types/doc.test.ts`        | `npm test` (lerna)                    |
| `apps/agent-baseline/baseline/score.test.ts` | a named step — apps are outside lerna |

What remains in this directory is deletable: the decision record, the
retrievability experiment, and this file.

## Commands

```bash
npm run build -w packages/cli      # generate the description index
npm test                           # includes the CLI and doc-file checks
npm run test -w apps/agent-baseline  # the scorer's calibration
npm run spike:score <path>         # count off-system findings in generated code
npm run dev -w apps/agent-baseline # the target app, and each arm beside its score

npx uikit-cli describe <C>         # what an agent actually calls
npx uikit-cli describe <C> --dense
npx uikit-cli init --agents        # bundle the context into a consuming project
npx uikit-cli validate <paths>     # prop values vs the types, classes vs the UnoCSS config
```

The index is generated and gitignored; `pretest` builds it before the CLI tests.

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
