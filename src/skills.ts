/**
 * Skills extension (SEP-2640, `io.modelcontextprotocol/skills`): the
 * `skills/` folder shipped in the npm package teaches an agent how to use
 * this server. Located relative to this module (works from `src/` in dev
 * and `dist/` when published), never the cwd.
 *
 * Loaded once per process (strict: a malformed skill is a build error, not
 * a runtime surprise). If the folder cannot be loaded the server still
 * serves its tools -- skills are guidance, not the contract -- and says why
 * on stderr.
 */
import { fileURLToPath } from "node:url";
import { nodeSkillFiles } from "@modelcontextprotocol/server/ext/skills/node";
import { SkillsExtension, type SkillCatalog } from "@modelcontextprotocol/server/ext/skills";

export const SKILLS_DIR = fileURLToPath(new URL("../skills", import.meta.url));

async function load(): Promise<SkillCatalog | undefined> {
  try {
    return await SkillsExtension.load(nodeSkillFiles(SKILLS_DIR), { strict: true, cacheHint: { ttlMs: 300_000, cacheScope: "public" } });
  } catch (e) {
    console.error(`math-grapher: skills not served (${e instanceof Error ? e.message : String(e)})`);
    return undefined;
  }
}

export const skillsCatalog: SkillCatalog | undefined = await load();
