#!/bin/bash
# Fast pre-PR checks. Runs on macOS and on Linux cloud sessions from a fresh clone.
set -uo pipefail
cd "$(dirname "$0")/.."

FAILED=()
run() { local name="$1"; shift; echo "== $name"; "$@" || FAILED+=("$name"); }
[ -d node_modules ] || npm ci --no-audit --no-fund
run "unit tests" npm test --silent
run "worker bundles (dry run)" env WRANGLER_SEND_METRICS=false npx --no-install wrangler deploy --dry-run --outdir "${TMPDIR:-/tmp}/things3-mcp-build"

if [ ${#FAILED[@]} -gt 0 ]; then
  printf 'Failed checks:\n'; printf '  - %s\n' "${FAILED[@]}"; exit 1
fi
echo "All checks passed"
