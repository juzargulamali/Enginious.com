import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { allRefFields, PATH_PREFIX } from "./refs.ts";
import { TECH_CATEGORIES } from "../../content/technologies.ts";

const sql = readFileSync(new URL("../../../supabase/migrations/20261217000000_relationships_publish_guards.sql", import.meta.url), "utf8");

// The list was last replaced by the Phase 5 migration; the Phase 2 and Phase 3 files keep their earlier rows (applied history is never edited).
const sql3 = readFileSync(new URL("../../../supabase/migrations/20261219000000_phase5_enquiry_brief.sql", import.meta.url), "utf8");
test("the database's list of link fields matches the content model", () => {
  const sql = sql3;
  const block = sql.slice(sql.indexOf("-- BEGIN cms_ref_fields"), sql.indexOf("-- END cms_ref_fields"));
  const rows = [...block.matchAll(/\('([a-z_]+)', '([a-z_]+)', '([a-z_]+)', '([^']+)'\)/g)].map((m) => `${m[1]}.${m[2]}>${m[3]}|${m[4]}`).sort();
  assert.deepEqual(rows, allRefFields().map((f) => `${f.type}.${f.key}>${f.target}|${f.label}`).sort());
});

test("the database's built-in categories and address prefixes match the site", () => {
  assert.ok(sql.includes(`array[${TECH_CATEGORIES.map((c) => `'${c.key}'`).join(", ")}]`));
  assert.deepEqual(PATH_PREFIX, { project: "/work/", technology: "/technologies/", article: "/insights/", role: "/careers/" });
});
