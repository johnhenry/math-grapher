# Changelog

All notable changes to `@johnhenry/math-grapher` will be documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.1.0] - 2026-12-26

### Changed

- Migrate the MCP server from `@modelcontextprotocol/sdk` 1.x to
  `@modelcontextprotocol/server` 2.x (zod 4). Tool names, descriptions,
  input schemas and results are unchanged (checked against a fixture
  captured from the 1.x server).
- Add the Skills extension (SEP-2640): `skills/math-grapher/` ships in the
  package and is served via `skills/list`, `skills/get` and `resources/read`.
- HTTP entry extracted to `createHttpServer(table)` (`src/http.ts`); it serves
  current-protocol and 2025-era clients on `POST /mcp` (stateless, SSE-framed
  responses as before). `GET /mcp` and `DELETE /mcp` now answer 405 (the
  1.x server opened an idle SSE stream / returned 200); a malformed JSON body
  now gets a JSON-RPC parse error (400) instead of a 500. Unknown tool names
  are now a JSON-RPC error (-32602) rather than an `isError` result, and
  argument-validation messages are worded by zod 4.
- Skills are loaded by the bin (`loadSkills()` in `src/skills.ts`, Node-only)
  and injected with `buildServer(table, { skills })` / `createHttpServer(table,
  skills)`, so the `.` entry stays free of `node:*` imports (browser bundles).
- Breaking (0.x) for programmatic users: `buildServer()` returns the 2.x
  `McpServer` type (import types from `@modelcontextprotocol/server`), and
  `zod` is now v4 for anything that shares schemas with this package.
  The CLI bin and its flags (`--http [port]`) are unchanged.

### Added

- Runnable examples under `examples/` (session basics, the graph-theory
  preset, snapshot/resume). Not wired into CI — the library API is
  pre-1.0 and unstable; the settled contract is the MCP tool surface.
- This changelog.

### Fixed

- The `maxCells` guard now also runs when the guarded operation fails, so
  a `session_get_cell`/`session_explain_cell`/`session_define` whose compute
  throws no longer leaves unresolved-`$cell` placeholder cells behind (#14).
- A rejected `session_define` over an existing cell leaves that cell on its
  previous definition (or free value) instead of bound to the rejected spec.
- Widen the `@johnhenry/math` dependency from `>=0.0.0 <0.1.0` to
  `>=0.0.0 <0.7.0`, so a consumer on `math` 0.1 to 0.6 gets one copy instead
  of a second, nested 0.0.x.
- The MCP server now reports the package version in `serverInfo` instead of
  a hard-coded `0.0.0`.

### Upgrading

- `^0.0.1` matches only `0.0.1`; change the range.
- Users of the command (`npx @johnhenry/math-grapher`) have nothing to change.
- If you call `buildServer()`, use `@modelcontextprotocol/server` 2.x and zod 4
  in your code; the 1.x SDK's transports do not accept the new server.
- HTTP clients: `GET` and `DELETE /mcp` answer 405, and an unknown tool is a
  JSON-RPC error (-32602), not a result with `isError`.

## [0.0.1] - 2026-09-27

### Fixed

- **#79**: the `@johnhenry/math` dependency was pinned `^0.0.0`, which (per
  npm's well-known 0.0.x-caret quirk — a caret range on a pre-1.0 `0.0.x`
  version only ever matches that EXACT version) installed a second, nested
  copy of `@johnhenry/math` once a consumer depended on any newer patch
  (e.g. `0.0.1`) at the top level — `instanceof`/CAS-object-identity checks
  across the two copies then silently diverge. Widened to the non-caret
  `">=0.0.0 <0.1.0"`, matching this range's established fix pattern
  elsewhere in the family (`browsermesh`, `hostable`, `servable`, …).
  Verified with a real `npm pack` + fresh-consumer install
  (`test/dep-range-dedupe.test.ts`) asserting `npm ls @johnhenry/math`
  resolves one copy, not two — confirmed failing against the pre-fix range
  before the fix, passing after.
- **#78**: `session.ts` imported `randomUUID` from `node:crypto` at module
  scope, reachable from the `.` entry (`index.ts` → `session.ts`), so
  bundling this package for the browser (e.g. to run the headless
  `SessionTable`/`buildServer` runtime in-page, as ORRERY's Grapher Cells
  room does) failed without a Node-builtin shim. Switched to
  `globalThis.crypto.randomUUID()` (Node ≥19, every modern browser),
  removing the `node:crypto` import outright rather than hiding it behind a
  conditional export. `node:http` (the `--http` Streamable HTTP transport)
  turned out to already live only in `src/cli.ts`, the `bin` entry — never
  imported by `.` — so no further isolation was needed there beyond adding
  an explicit `browser` condition to the `.` export (documenting the
  guarantee going forward, see `package.json`'s `exports` map) and a
  regression test (`test/browser-bundle.test.ts`) that bundles `src/index.ts`
  with esbuild under `platform: 'browser'` and asserts both a clean build
  and that `cli.ts` never re-enters that bundle's graph. See the new
  "Platform" section in the README.

## [0.0.0] - 2026-08-25

Provenance entry — the state of the repo when this changelog was introduced,
not a release cut on this date.

- Split out of [mallory#163](https://github.com/johnhenry/mallory/issues/163)
  after its headless-`CellGraph` feasibility spike.
- v1 implemented per `docs/design.md`: `SessionTable` session runtime with
  per-session call serialization, the `OP_CATALOG` define-spec model
  (`math_eval`, `graph_parse_edge_list`, `graph_analyze`,
  `graph_bfs`/`dfs`/`dijkstra`), `session_*` MCP tools including
  `session_explain_cell` (#5), `session_snapshot`/`session_resume` (#6),
  and per-op capability gating (#7, no gated op in the catalog yet).
- Transports: stdio (default) and Streamable HTTP (`--http [port]`).
- Resource guards overridable via `MATH_GRAPHER_MAX_SESSIONS` /
  `MATH_GRAPHER_MAX_CELLS` / `MATH_GRAPHER_EVAL_BUDGET_MS` /
  `MATH_GRAPHER_MAX_PAYLOAD_BYTES`.
- npm-only (no JSR): blocked upstream by
  [modelcontextprotocol/typescript-sdk#2701](https://github.com/modelcontextprotocol/typescript-sdk/issues/2701).
