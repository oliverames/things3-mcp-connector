---
name: verify
description: Run targeted local verification for things3-mcp-connector changes. Use before committing, when asked to verify or check a change, or before handoff in things3-mcp-connector (hosted OAuth MCP Worker for Things 3, companion app UI).
---

# Verify things3-mcp-connector

Run only the checks that cover what changed, then report them.

Before opening a PR, run `bash scripts/check.sh` from the repo root; it is the pre-PR gate and the cloud Stop hook runs it too.

## Steps

1. Run the tests and confirm the Worker bundles without deploying:
   ```bash
   npm test
   npx wrangler deploy --dry-run
   ```
   Narrow with `node --test test/<file>.test.js` when only one area changed.
2. If the companion app UI changed, run `npm run build:app` and verify the output.
3. Report the exact commands, exit codes, and observed output.
