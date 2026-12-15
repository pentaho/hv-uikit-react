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

Only what apps install matters: the libraries under `packages/` with their dependencies and peers. Our lockfile, dev
dependencies and the private apps (docs, demos) never reach an app.

- **Finding them.** Each pull request, the nightly run and a daily scan of both branches
  ([security.yml](.github/workflows/security.yml)) run
  [audit-published.mjs](.github/scripts/security/audit-published.mjs). It fails at high and above; the daily scan
  opens an issue per branch while it fails.
- **Fixing them without breaking apps.** A security fix is a patch release that only widens ranges, e.g.
  `"^1.2.0"` → `"^1.2.0 || ^2.0.1"`. It never raises a peer minimum, changes `engines` or drops a version apps may be
  on. Most advisories need no release: the fixed version is already inside our range and apps get it with
  `npm update`. Only a change to a published `dependencies` or `peerDependencies` range needs one.
- **Fixed only in a new major of the dependency.** When the fix can't ship without breaking apps, the advisory goes into
  [accepted-advisories.json](.github/security/accepted-advisories.json) with the package, a reason and a review date
  at most a year ahead, and the move lands in our next major. The audit reports it until that date and fails after.
- **Both majors.** Every fix lands on `master` and `v6.x`. Both release on the 1st and 15th of each month
  ([release.yml](.github/workflows/release.yml)); a fix can also be released earlier by running that workflow.
