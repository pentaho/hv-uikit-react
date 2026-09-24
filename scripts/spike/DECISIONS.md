# HVUIKIT-7481 — approach and tools for agent context

Decisions, trade-offs and risks for giving agents enough UI Kit context to write
on-system code. Each decision was tested against this repository rather than
chosen on paper; the evidence is cited so it can be re-checked.

Status of this document: spike output, kept as the record of why. The code it
describes has been adopted — extraction is `packages/cli`'s build step, and the
checks run in CI from the packages they cover. This file should move to `docs/`,
under review, when someone owns it there.

---

## 1. How to describe components, machine-readably

**Chosen.** Extract everything derivable from source; author only what is not.

| Field                                  | Source                                                 |
| -------------------------------------- | ------------------------------------------------------ |
| props, types, required, descriptions   | `react-docgen-typescript` on `<C>.tsx`                 |
| style classes and their JSDoc          | `createClasses()` in `<C>.styles.{ts,tsx}`, via TS AST |
| design tokens used                     | `theme.*` references in styles                         |
| examples                               | exported Storybook stories, via TS AST                 |
| usage, best practices, a11y, decisions | hand-written `<C>.doc.ts`                              |

**`react-docgen` does not work here.** Storybook is configured with it
(`.storybook/main.ts:52`) and it returns **0 props** for `HvButton`, because the
props come from TypeScript types it cannot resolve. `react-docgen-typescript`
returns them all. Storybook's own docs tab is likely affected.

**Guidance is colocated** as `<C>.doc.ts`, beside the component, typed as
`HvComponentDoc`. Colocation means an API change and its guidance land in the
same pull request. The first attempt put guidance in `apps/docs` MDX frontmatter;
that splits a single change across two packages and was reverted.

**`.doc.ts`, not `.doc.mjs`.** Astryx (Meta's public design system) uses `.mjs`
with a `@type` JSDoc annotation. In this repo `allowJs` is on but `checkJs` is
unset, so that annotation would be decorative. With `.doc.ts` the schema is
enforced: setting an invalid `status` produces a TS error and fails CI.

**Trade-offs**

- Extraction is free; authoring is not. All 78 core components extract in 41s
  with 0 failures. **24 of 78** have authored guidance. The ratio, not the
  tooling, is the cost.
- Doc files are build-time only. They are not exported and do not ship —
  verified: 0 `.doc.*` entries in `npm pack`.

**Risks**

- **Components inheriting upstream types cannot be described by extraction.**
  `HvGridProps extends Omit<MuiGridProps, …>`, so MUI's entire system surface
  resolves as ours: 115 props, 9% documented, including `sx` — which
  `Grid.tsx:216` destructures and never forwards. Advertising it would make an
  agent _worse_ than no context. Mitigated by `props.only` in the doc schema,
  which states the real surface; a denylist was tried first and does not scale.
- Authored guidance can go stale silently. `Grid.doc.ts` claims `sx` is dropped;
  nothing fails if someone starts forwarding it. See "not decided" below.
- **Authored guidance can also be wrong on arrival.** While reviewing this work I
  asserted, in `Dialog.doc.ts`, that focus moves into the dialog on open and
  returns to the trigger on close. Writing a test for it showed focus lands on
  MUI's `.MuiDialog-container`, outside the `role="dialog"` element — the claim
  was more specific than the behaviour supports, and it was removed. It was
  inferred from knowing MUI rather than checked. Nothing in the pipeline would
  have caught it; only writing the test did.

---

## 2. How agents look up the UI Kit

**Chosen, with the transport deliberately left open.** `uikit-cli describe
<Component>` serves a build-time index; `--dense` gives a token-efficient variant.

Extraction needs TypeScript sources, which are not published, so the CLI cannot
extract at runtime. The index is generated at build time and served — that
constraint shapes the design more than the CLI-vs-MCP question does.

**Trade-offs**

- The whole library is **~40k tokens full, ~8k dense** (of ~120k usable). At 8k,
  bundling everything is affordable, so retrieval is an optimisation rather than
  a requirement. An earlier estimate of "~40 components fit" was wrong.
- For the 54 components without authored guidance, dense output is an import
  line and a props list — information an agent already has from the shipped
  `.d.ts`. The payload is thin for those, which is why the transport choice is
  not urgent.

**Risks**

- **`uikit-cli` is not installed where it is needed.** Neither the scaffolded
  baselines nor the real POC app depend on it, so `npx uikit-cli describe` would
  fetch from npm on every call. Closing this is the next step, not more transport.
- **Version coupling.** An MCP server or a globally-run CLI describes _a_
  version. A product on `v6.x` querying a v7 source gets confidently wrong
  answers. Only bundling at scaffold time keeps context pinned to the installed
  version.

**MCP: not now.** Its value is search over a corpus too large to bundle. At 8k
tokens there is no such corpus. It would earn its keep pointed at the _decision_
memory — migration guide, 19 changelogs, 8112 commits, 1261 PRs — which is
unbounded and currently unindexed.

---

## 3. How agents are set up in a product repo

**Chosen.** Nested `AGENTS.md`: root, `packages/`, `apps/docs/`.

The six files in `.github/instructions/` already held the rules; they were
converted rather than rewritten, and now point at `AGENTS.md` while keeping their
`applyTo` frontmatter so Copilot still scopes correctly. 171 duplicated lines
removed; 0 duplicated rules remain.

**Trade-offs**

- Two files per rule set (the pointer and the canonical source) instead of one.
  Accepted because Copilot needs `applyTo` and `AGENTS.md` is tool-agnostic.

**Risks**

- Nothing verifies the pointers stay valid. Links and anchors were checked once,
  by hand.

---

## 4. Which tooling runs the design-system checks

**Still parked, but narrower.** A first consumer now exists — `uikit-cli
validate`, see §7 — so the question is no longer whether there are rules, only
where they run: a lint plugin in each consuming repo, or a command the repo
calls. The CLI was the cheaper place to prove the idea; it does not settle the
lint question.

Relevant measurement if this restarts: **oxlint 1.63 → 1.82 surfaces ~891
findings** in this repo. Any new rule must start as a warning or be baselined.
oxlint's JS plugin API is still alpha, so ESLint remains the fallback.

---

## 5. Whether design tokens need an exchange format now

**Parked.** TypeScript tokens stay the source. DTCG export only matters for the
Figma contract, which is explicitly post-gate. Recorded, not built.

---

## 6. Whether a maintainer wiki adds value

**Decided: no, for anything the agent work depends on.**

A GitHub wiki is a git repo of markdown, and `AGENTS.md` can link to it — both
true, and Astryx does exactly that. The argument is not technical:

```
pentaho/hv-uikit-react.wiki — 4 pages, 1 commit, last touched 2023-02-03
  Architecture-Document---[Draft].md   still "[Draft]" after 3.5 years
  Definition-of-Done.md
  Github-Actions-Configurations.md
  Home.md
```

That is the measured outcome for this team, not a prediction. Two further
reasons: a wiki has one live version, while this repo maintains `master` and
`v6.x` whose component APIs differ; and it has no PR review or CI.

Version-independent process material (Definition of Done, release process) is
fine where it is. Anything the CLI or retrieval must see belongs in the repo.

**Unrelated but worth acting on:** `Github-Actions-Configurations.md` lists
internal runner IPs and hostnames on a _public_ wiki, and has since 2023.

---

## 7. Where validation rules come from, and where the CLI lives

**Decided: rules derive from the component types; one package.**

Two questions, settled together because the second follows from the first. The
answer to the first generalises, so class names are covered here too.

### Values are derived, never transcribed

`react-docgen-typescript` already expands union and template-literal types, so a
prop's legal values are available without anyone writing them down:

```
HvButtonVariant = Variant | `${ColorVariant}${TypeSuffix}` | "semantic"
  → 19 values, `secondarySubtle` among them
```

Build time emits these to `enums.json` — 94 props across 50 components, 6.5KB —
and `uikit-cli validate` reads it. No value is named anywhere in the command, and
a test fails if one ever appears there.

The alternative, a list maintained by hand per component, was prototyped on the
`rd/agents` branch and shows the failure mode plainly: its `HvButton` list spells
five variants `Sutle` rather than `Subtle`, so it rejects
`variant="secondarySubtle"` — which this repository ships in `apps/default-app`,
`SqlEditor` and `ConfirmationDialog`. That file calls itself a scaffold and the
typo is not the charge against it. The charge is that nothing could have caught
it: a transcribed list has no relationship to the type it claims to describe, so
it drifts silently, and a linter that rejects correct code gets switched off.

Cost of listing values rather than the word `enum`: dense context grows 7.8%
(~0.6k tokens). It also repairs a real defect — `variant:enum` gave an agent
nothing to act on.

### Utility classes, by the same rule

A class name is the other half of the same problem, and a worse one: a stale or
misspelled utility reaches the DOM as an attribute with no rule behind it, and
the element simply renders unstyled. Nothing in the compiler or the bundler
objects.

`validate` answers "is this a real utility" by generating the token with the
**project's own UnoCSS config**, loaded from disk. An earlier draft named the
presets here instead and reported every `i-ph-*` icon as unknown — the same
mistake as a transcribed value list, made one layer up.

Two properties keep it usable:

- **Namespaces are calibrated from the code being checked.** A token is only
  reported when the project uses that namespace successfully somewhere else:
  `text-md` is reported because `text-sm` resolved, while `nextra-code` is not,
  because no `nextra-*` ever does. An app full of hand-written class names is not
  buried in findings, and no allow-list has to be maintained. The cost is that
  the check calibrates against whatever it is given, so it wants the project
  rather than a single file.
- **Icon utilities are skipped**, by prefix read from the config. They resolve
  from icon collections when the bundler runs and cannot resolve here.

It also reports classes named in `.ts` files, where UnoCSS never looks. That one
found a real bug in `apps/agent-baseline`: a status-colour map in `data.ts` whose
classes rendered nothing.

Across 1395 files of this repository it reports four, all real: `rounded-circle`
(a Bootstrap name), `text-md` twice, and `border-borderString`.

`@unocss/config` and `@unocss/core` are optional peers. Without them the command
still checks prop values and says class names went unchecked.

### One package

`validate` lives in `packages/cli` beside `create`, `describe` and `init` rather
than in a second package. One install, and the bundled descriptions and derived
values ship from the same build, so they cannot drift apart across versions.

### Limits

Both checks are sound rather than complete — they under-report instead of
inventing findings, which is the trade a linter has to make to stay switched on.

- **Only string literals.** `variant={x}` is skipped, because its value is not
  knowable without type information this command does not have. `tsc` already
  covers the computed cases. Across 1395 files of this repository the prop check
  reports nothing at all.
- **The JSX scan is regex-scoped.** Adequate for attribute literals, and would
  not be for anything structural.
- **Class namespaces calibrate against what they are given.** Run over one file,
  a stale class whose namespace appears nowhere else goes unreported. Run over
  the project, it does not.

---

## Not decided

- **How to keep authored claims true.** `migration.md:55` described
  `@pentaho/uikit-config` as public while it was `private: true` — not wrong when
  written, stale when the code moved. Fixed by #5281, but nothing in CI compares
  documentation against behaviour, and the doc files now carry the same exposure.
- **Coverage.** 24 of 78 components have guidance. Below some threshold this
  machinery does not pay for itself, and that threshold is still unknown — the
  first baseline run did not isolate it, because every finding it produced was
  version drift rather than missing description.
- **Whether any of this changes what an agent writes.** That is HVUIKIT-7482.
  Until it runs, the supportable claim is that the `sx` trap now reaches the
  agent — not that the agent heeds it.
