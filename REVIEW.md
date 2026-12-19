# Review instructions

Failure in this repo means broken Things 3 MCP connector or Cloudflare Worker auth/routing, leaking tokens, or unintended task mutations. Those are always Important.

- Every claim about behavior needs a file path and line number as evidence.
- If a bug is part of a pattern, name the pattern so every call site gets fixed.
- There is no dry-run mode. On mutating MCP tools, check the OAuth checks, error handling, and that destructive tools keep the explicit-confirmation guidance in the server instructions (`src/things-mcp.js:57`).
- Skip lockfiles and anything `npm test` already checks.
- Style and naming are a Nit. Report five of those at most.
