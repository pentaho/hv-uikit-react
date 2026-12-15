# Security

## Supported versions

| Version | Packages            | Branch   | Security fixes |
| ------- | ------------------- | -------- | -------------- |
| 7.x     | `@pentaho/*`        | `master` | Yes            |
| 6.x     | `@hitachivantara/*` | `v6.x`   | Yes            |
| < 6     | `@hitachivantara/*` | —        | No             |

## Reporting a vulnerability

Please don't open a public issue. Report it privately from the repository's **Security** tab
(**Report a vulnerability**).

## How we fix vulnerabilities

Only what apps install matters: the libraries under `packages/` with their dependencies and peers, and the copies of
react, react-dom, react-router-dom and @emotion that `@pentaho/app-shell-vite-plugin` bundles into its build. Our dev
dependencies and the private apps (docs, demos) never reach an app.

- **Finding them.** Each pull request, the nightly run and a daily scan of both branches
  ([security.yml](.github/workflows/security.yml)) run
  [audit.sh](.github/security/audit.sh) ([better-npm-audit](https://github.com/jeemok/better-npm-audit) on the libraries only). Pull requests and the nightly run fail at high
  and above; the daily scan opens an issue per branch while it fails. Releases only report, so an advisory nobody can
  fix yet doesn't hold back other fixes.
- **Fixing them without breaking apps.** A security fix is a patch release that only widens ranges, e.g.
  `"^1.2.0"` → `"^1.2.0 || ^2.0.1"`. It doesn't raise a peer minimum, change our `engines` or drop a version apps may
  be on. Most advisories need no release: the fixed version is already inside our range and apps get it with
  `npm update`. A change to a published `dependencies` or `peerDependencies` range is released on its own.
- **Bundled copies.** Updating the lockfile isn't enough for the copies the vite plugin bundles: also raise that
  package's minimum in the plugin's `devDependencies` and commit it as `fix(app-shell-vite-plugin): …`, so the plugin
  is rebuilt and released with the fixed copy. Apps see no range change.
- **Fixed only in a new major of the dependency.** When the fix can't ship without breaking apps, the advisory goes into
  [.nsprc](.nsprc) with notes (the package and why) and an expiry date
  at most a year ahead, and the move lands in our next major. The audit reports it until that date and fails after.
- **Exceptions.** In December 2026 both majors moved the App Shell packages to i18next 27 to fix GHSA-6jcc-5g8w-32mx,
  as no fixed version exists for 24 or 25. i18next 27 needs Node.js 22 or later.
- **Both majors.** Every fix lands on `master` and `v6.x`. Both release on the 1st and 15th of each month
  ([release.yml](.github/workflows/release.yml)); a fix can also be released earlier by running that workflow.
