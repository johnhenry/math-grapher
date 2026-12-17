/**
 * Streamable HTTP entry (docs/design.md §7), split out of the CLI so it is
 * testable. One process, ONE shared `SessionTable`; `createMcpHandler`
 * builds a fresh `buildServer(table)` per request, so sessionIds ride in
 * tool args, not in transport state -- no session affinity needed.
 *
 * Serves both protocol eras on the same endpoint: current-protocol clients
 * through the modern path (a JSON body, upgraded to SSE only when a request
 * emits related messages), and 2025-era clients through the SDK's stateless
 * legacy fallback (JSON or SSE, whatever the client's Accept allows).
 */
import { createServer, type Server } from "node:http";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { toNodeHandler } from "@modelcontextprotocol/node";
import type { SkillCatalog } from "@modelcontextprotocol/server/ext/skills";
import { buildServer } from "./server.ts";
import type { SessionTable } from "./session.ts";

export function createHttpServer(table: SessionTable, skills?: SkillCatalog): Server {
  const handle = toNodeHandler(createMcpHandler(() => buildServer(table, { skills })));
  return createServer(async (req, res) => {
    if (req.url !== "/mcp") {
      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "not found -- the MCP endpoint is POST /mcp" }));
      return;
    }
    try {
      await handle(req, res);
    } catch (e) {
      if (!res.headersSent) {
        res.writeHead(500, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }));
      }
    }
  });
}
