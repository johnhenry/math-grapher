#!/usr/bin/env node
/**
 * `math-grapher` -- run the session server (docs/design.md §7).
 *
 * - Default: stdio, the transport every MCP host speaks natively. The
 *   primary entry: sessions live exactly as long as this process (§1's
 *   in-memory-ephemeral lifetime is literally process lifetime).
 * - `--http [port]` (default 3920): Streamable HTTP. One process, ONE
 *   shared SessionTable; the MCP layer itself runs stateless per request
 *   (stateless per request) because grapher's
 *   sessionIds ride inside tool args, not in transport state -- so no
 *   session-affinity plumbing is needed.
 *
 * A running server IS the write opt-in (§4) -- launching this binary is
 * the security decision; there are no further env gates here.
 */
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createHttpServer } from "./http.ts";
import { limitsFromEnv } from "./limits.ts";
import { buildServer } from "./server.ts";
import { SessionTable } from "./session.ts";
import { loadSkills } from "./skills.ts";

const args = process.argv.slice(2);
const table = new SessionTable(limitsFromEnv());
const skills = await loadSkills();

const httpFlagIndex = args.indexOf("--http");
if (httpFlagIndex === -1) {
  // serveStdio builds one server per connection and handles both protocol eras.
  serveStdio(() => buildServer(table, { skills }));
} else {
  const portArg = args[httpFlagIndex + 1];
  const port = portArg && /^\d+$/.test(portArg) ? Number(portArg) : 3920;
  createHttpServer(table, skills).listen(port, () => {
    console.error(`math-grapher: Streamable HTTP on http://localhost:${port}/mcp (sessions are in-memory, per-process)`);
  });
}
