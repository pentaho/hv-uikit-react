#!/bin/sh
# Audits what apps install: the libraries under packages/ with their dependencies and peers, without the private
# apps (docs, demos) or dev dependencies. Fails at the level given (default: high) unless the advisory is accepted in
# .nsprc, with notes and an expiry date at most a year ahead (better-npm-audit).
# npm's own workspace setting scopes the audit. It goes in a temporary user config (lowercase, which is the name
# `npm run` passes down), so nothing else is affected.
set -e
config="$(mktemp)"
for dir in packages/*/; do echo "workspace[]=${dir%/}"; done > "$config"
NO_COLOR=1 npm_config_userconfig="$config" exec better-npm-audit audit --production --level "${1:-high}" \
  --require-notes --require-expiry --max-expiry-days 366
