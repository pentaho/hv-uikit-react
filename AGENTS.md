# hv-uikit-react

The UI Kit monorepo: npm workspaces under `packages/`, `apps/` and `templates/`. Setup, scripts and pull requests:
[CONTRIBUTING](.github/CONTRIBUTING.md).

Before changing files, read the instructions for them (Copilot loads these by path on its own):

| Changing                                                                   | Read                                                                                                                                                   |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Anything                                                                   | [global](.github/instructions/global.instructions.md)                                                                                                  |
| A component (`packages/*/**/*.tsx`)                                        | [component](.github/instructions/component.instructions.md), [contracts](.github/instructions/component-contracts.instructions.md) and its design note |
| Its styles (`*.styles.ts`)                                                 | [component-styles](.github/instructions/component-styles.instructions.md)                                                                              |
| Tests (`*.test.tsx`)                                                       | [test](.github/instructions/test.instructions.md)                                                                                                      |
| Stories (`*.stories.tsx`)                                                  | [stories](.github/instructions/stories.instructions.md)                                                                                                |
| The docs site (`apps/docs`)                                                | [doc](.github/instructions/doc.instructions.md)                                                                                                        |
| The agent tooling (`packages/tools`, `cli`, `figma`, `agent`, `templates`) | [docs/agent-tooling.md](docs/agent-tooling.md) and the package's README                                                                                |

Checks before finishing: `npm run check` (lint, format, types) and the tests of the packages you changed
(`npm test -w packages/<name> -- --run`).

To look a component, token or design rule up as consumers' agents do:
`npm run build -w packages/styles -w packages/core -w packages/tools`, then
`node packages/tools/dist/cli.js info HvDialog` (also `components`, `tokens`, `rules`;
[packages/tools](packages/tools/README.md#development)).
