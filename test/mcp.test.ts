import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client, InMemoryTransport, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { SkillsClient } from "@modelcontextprotocol/client/ext/skills";
import { createHttpServer } from "../src/http.ts";
import { buildServer } from "../src/server.ts";
import { SessionTable } from "../src/session.ts";
import { loadSkills } from "../src/skills.ts";
import { runScenario } from "./scenario.ts";

const SKILLS_DIR = fileURLToPath(new URL("../skills", import.meta.url));
const skillsCatalog = await loadSkills();
assert.ok(skillsCatalog, "skills must load in tests");
const baseline = JSON.parse(readFileSync(new URL("./fixtures/baseline-v1.json", import.meta.url), "utf8")) as {
  tools: Array<{ name: string; description: string; inputSchema: unknown }>;
  calls: unknown[];
};

async function connect(table = new SessionTable()): Promise<Client> {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await buildServer(table, { skills: skillsCatalog }).connect(a);
  const client = new Client({ name: "test", version: "0.0.0" });
  await client.connect(b);
  return client;
}

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? filesUnder(join(dir, n)) : [join(dir, n)]));
}

// ---- tools: identical to the unmodified v1 server -----------------------

test("tools/list matches the baseline captured from the SDK 1.x server (names, descriptions, schemas)", async () => {
  const client = await connect();
  const tools = (await client.listTools()).tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema }));
  assert.deepEqual(tools.map((t) => t.name), baseline.tools.map((t) => t.name));
  for (const t of tools) {
    const want = baseline.tools.find((b) => b.name === t.name)!;
    assert.equal(t.description, want.description, `${t.name} description`);
    // zod 4's JSON Schema output may add/omit cosmetic keys ($schema, additionalProperties); compare what an agent relies on.
    const got = t.inputSchema as { properties?: Record<string, unknown>; required?: string[] };
    const exp = want.inputSchema as { properties?: Record<string, unknown>; required?: string[] };
    assert.deepEqual(Object.keys(got.properties ?? {}).sort(), Object.keys(exp.properties ?? {}).sort(), `${t.name} properties`);
    assert.deepEqual([...(got.required ?? [])].sort(), [...(exp.required ?? [])].sort(), `${t.name} required`);
  }
  await client.close();
});

test("tool calls return exactly what the SDK 1.x server returned (baseline scenario)", async () => {
  const client = await connect();
  const got = await runScenario({ callTool: (p) => client.callTool(p) });
  assert.deepEqual(got, baseline.calls);
  await client.close();
});

test("invalid tool input is still rejected (enum kind)", async () => {
  const client = await connect();
  const r = await client.callTool({ name: "session_open", arguments: { kind: "bogus" } }).catch((e: unknown) => e);
  assert.ok(r instanceof Error || (r as { isError?: boolean }).isError === true);
  await client.close();
});

// ---- skills ---------------------------------------------------------------

test("skills/list returns the math-grapher skill with a valid, digest-verified manifest", async () => {
  const client = await connect();
  const skills = new SkillsClient(client);
  assert.equal(skills.supported, true);
  const { skills: entries } = await skills.list();
  assert.deepEqual(entries.map((e) => e.frontmatter.name), ["math-grapher"]);
  const entry = entries[0]!;
  assert.match(String(entry.frontmatter.description), /\S/);
  assert.equal(entry.uri, "skill://math-grapher/SKILL.md");
  // every file on disk is listed, and reading verifies size + digest
  const onDisk = filesUnder(join(SKILLS_DIR, "math-grapher")).map((f) => relative(join(SKILLS_DIR, "math-grapher"), f)).sort();
  assert.ok(onDisk.includes("SKILL.md"));
  for (const rel of onDisk) {
    const f = await skills.read(entry, rel);
    assert.equal(f.verified, true);
    assert.deepEqual(Buffer.from(f.bytes), readFileSync(join(SKILLS_DIR, "math-grapher", rel)), String(rel));
  }
  await client.close();
});

test("skills/get returns the entry for the SKILL.md URI, and manifest uris/sizes/digests match disk bytes", async () => {
  const client = await connect();
  const skills = new SkillsClient(client);
  const [entry] = (await skills.list()).skills;
  const { skill } = await skills.get(entry!.uri);
  assert.equal(skill.frontmatter.name, "math-grapher");
  const prefix = "skill://math-grapher/";
  assert.notEqual(skill.resources, "dynamic");
  const resources = skill.resources as Array<{ uri: string; digest: string; size: number }>;
  const listed = resources.map((r) => r.uri.slice(prefix.length)).sort();
  const onDisk = filesUnder(join(SKILLS_DIR, "math-grapher")).map((f) => relative(join(SKILLS_DIR, "math-grapher"), f)).sort();
  assert.deepEqual(listed, onDisk);
  for (const r of resources) {
    const bytes = readFileSync(join(SKILLS_DIR, "math-grapher", r.uri.slice(prefix.length)));
    assert.equal(r.size, bytes.length);
    assert.equal(r.digest, `sha256:${createHash("sha256").update(bytes).digest("hex")}`);
  }
  await client.close();
});

test("resources/read of a skill file returns bytes identical to disk", async () => {
  const client = await connect();
  const [entry] = (await new SkillsClient(client).list()).skills;
  const res = await client.readResource({ uri: entry!.uri });
  const c = res.contents[0] as { text?: string };
  assert.equal(c.text, readFileSync(join(SKILLS_DIR, "math-grapher", "SKILL.md"), "utf8"));
  await client.close();
});

test("skill content: every tool name it mentions is a real tool, and every real tool is mentioned", async () => {
  const client = await connect();
  const real = (await client.listTools()).tools.map((t) => t.name);
  const text = filesUnder(join(SKILLS_DIR, "math-grapher")).map((f) => readFileSync(f, "utf8")).join("\n");
  for (const name of real) assert.ok(text.includes(name), `skill never mentions ${name}`);
  for (const m of text.matchAll(/\bsession_[a-z_]+\b/g)) assert.ok(real.includes(m[0]), `skill mentions unknown tool ${m[0]}`);
  await client.close();
});

// ---- HTTP: 2025-era and 2026-era clients both work --------------------------

async function withHttp(fn: (url: string, table: SessionTable) => Promise<void>): Promise<void> {
  const table = new SessionTable();
  const server = createHttpServer(table, skillsCatalog);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  try {
    await fn(`http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`, table);
  } finally {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  }
}

async function rpc(url: string, body: unknown): Promise<{ status: number; json: any }> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  const data = res.headers.get("content-type")?.includes("text/event-stream") ? text.split("\n").find((l) => l.startsWith("data:"))!.slice(5) : text;
  return { status: res.status, json: JSON.parse(data) };
}

test("HTTP: a 2025-era client (initialize, tools/list, tools/call over JSON-or-SSE) still works and shares one SessionTable", async () => {
  await withHttp(async (url, table) => {
    const init = await rpc(url, { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "old", version: "1" } } });
    assert.equal(init.status, 200);
    assert.equal(init.json.result.serverInfo.name, "math-grapher");
    const list = await rpc(url, { jsonrpc: "2.0", id: 2, method: "tools/list" });
    assert.deepEqual(list.json.result.tools.map((t: { name: string }) => t.name), baseline.tools.map((t) => t.name));
    const open = await rpc(url, { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "session_open", arguments: { kind: "generic" } } });
    const { sessionId } = JSON.parse(open.json.result.content[0].text);
    assert.equal(table.list().length, 1);
    const cell = await rpc(url, { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "session_set_cell", arguments: { sessionId, cell: "x", value: 1 } } });
    assert.equal(JSON.parse(cell.json.result.content[0].text).ok, true);
  });
});

test("HTTP: a current-protocol client lists and verifies skills and calls tools; non-/mcp paths 404", async () => {
  await withHttp(async (url) => {
    const client = new Client({ name: "new", version: "1" });
    await client.connect(new StreamableHTTPClientTransport(new URL(url)));
    const skills = new SkillsClient(client);
    const { skills: entries } = await skills.list();
    assert.deepEqual(entries.map((e) => e.frontmatter.name), ["math-grapher"]);
    const f = await skills.read(entries[0]!);
    assert.equal(f.verified, true);
    const r = await client.callTool({ name: "session_list", arguments: {} });
    assert.equal(r.isError, undefined);
    await client.close();
    const miss = await fetch(url.replace("/mcp", "/nope"));
    assert.equal(miss.status, 404);
  });
});
