/**
 * Skills extension (SEP-2640, `io.modelcontextprotocol/skills`): the
 * `skills/` folder shipped in the npm package teaches an agent how to use
 * this server. Located relative to this module (works from `src/` in dev
 * and `dist/` when published), never the cwd.
 *
 * Node-only and deliberately NOT imported by `server.ts`/`index.ts`: the
 * `node:fs`-backed loader is imported dynamically inside `loadSkills()`, so
 * the `.` entry stays free of `node:*` imports (browser bundles). The bin
 * (`cli.ts`) loads the catalog once per process and hands it to
 * `buildServer(table, { skills })`.
 *
 * Strict: a malformed skill is a build error, not a runtime surprise. If the
 * folder cannot be loaded the server still serves its tools -- skills are
 * guidance, not the contract -- and says why on stderr.
 */
import type { SkillCatalog } from "@modelcontextprotocol/server/ext/skills";

export async function loadSkills(skillsDir?: string): Promise<SkillCatalog | undefined> {
  try {
    const { fileURLToPath } = await import("node:url");
    const { nodeSkillFiles } = await import("@modelcontextprotocol/server/ext/skills/node");
    const { SkillsExtension } = await import("@modelcontextprotocol/server/ext/skills");
    const dir = skillsDir ?? fileURLToPath(new URL("../skills", import.meta.url));
    return await SkillsExtension.load(nodeSkillFiles(dir), { strict: true, cacheHint: { ttlMs: 300_000, cacheScope: "public" } });
  } catch (e) {
    console.error(`math-grapher: skills not served (${e instanceof Error ? e.message : String(e)})`);
    return undefined;
  }
}
