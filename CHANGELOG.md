# Changelog

## Unreleased

- Migrate the MCP server from `@modelcontextprotocol/sdk` 1.x to
  `@modelcontextprotocol/server` 2.x (zod 4). Tool names, descriptions,
  input schemas and results are unchanged (checked against a fixture
  captured from the 1.x server).
- Add the Skills extension (SEP-2640): `skills/math-grapher/` ships in the
  package and is served via `skills/list`, `skills/get` and `resources/read`.
- HTTP entry extracted to `createHttpServer(table)` (`src/http.ts`); it serves
  current-protocol and 2025-era clients on `POST /mcp` (stateless; the SDK
  answers 2025-era session operations such as GET/DELETE itself).
- Breaking (0.x) for programmatic users: `buildServer()` returns the 2.x
  `McpServer` type (import types from `@modelcontextprotocol/server`), and
  `zod` is now v4 for anything that shares schemas with this package.
  The CLI bin and its flags (`--http [port]`) are unchanged.
