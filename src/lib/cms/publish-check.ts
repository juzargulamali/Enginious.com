// What may go live. Used by the single publish action and by the bulk "reviewed import" publish, so both apply the same rules.
// Takes the database client as a parameter and imports only pure modules, so a unit test can run it with a stand-in client.
import { cleanData, validateForPublish, type Data, type FieldErrors, type TypeDef } from "./schema.ts";
import { publishBlocks, reviewNotes } from "./review.ts";
import { effectiveTechCategories, type TechCategoryDef } from "../../content/technologies.ts";

type Res = { data: unknown; error: unknown };
/** The two reads this needs from a Supabase client. */
export interface PublishCheckClient {
  rpc(fn: "cms_type_initialised"): PromiseLike<Res>;
  from(table: "content_published"): { select(cols: string): { eq(c: string, v: string): { eq(c: string, v: string): { eq(c: string, v: string): { maybeSingle(): PromiseLike<Res> } } } } };
}

export type Checked<T> = { ok: true; value: T } | { ok: false; error: string };
const SETTINGS_UNREADABLE = "The published category list could not be read, so this was not published. Nothing has changed. Try again in a moment; if it keeps happening, check the database connection.";

/**
 * The technology categories the PUBLIC site is using right now, by the same rule as the public content pipeline (lib/content/assemble.ts):
 * the published Site settings once Settings are served from the CMS, otherwise (and for an empty list) the built-in categories.
 * Unpublished Site settings edits never count. A failed read is reported, never treated as "no restriction".
 */
export async function liveTechCategories(sb: PublishCheckClient): Promise<Checked<TechCategoryDef[]>> {
  try {
    const init = await sb.rpc("cms_type_initialised");
    if (init.error || !Array.isArray(init.data)) return { ok: false, error: SETTINGS_UNREADABLE };
    const fromCms = (init.data as unknown[]).includes("setting");
    if (!fromCms) return { ok: true, value: effectiveTechCategories(false, undefined) };
    const site = await sb.from("content_published").select("data").eq("type", "setting").eq("locale", "en").eq("slug", "site").maybeSingle();
    if (site.error) return { ok: false, error: SETTINGS_UNREADABLE };
    return { ok: true, value: effectiveTechCategories(true, (site.data as { data?: unknown } | null)?.data) };
  } catch {
    return { ok: false, error: SETTINGS_UNREADABLE };
  }
}

/** Every reason an item cannot be published, by field. For a technology this includes its category against the live category list. */
export async function publishErrors(sb: PublishCheckClient, def: TypeDef, title: string, draft: unknown, live?: TechCategoryDef[]): Promise<Checked<{ data: Data; errors: FieldErrors }>> {
  const { data, errors: formatErrors } = cleanData(def, draft);
  const errors = { ...formatErrors, ...validateForPublish(def, title, data) };
  if (def.type === "technology" && !errors.category) {
    let categories = live;
    if (!categories) { const r = await liveTechCategories(sb); if (!r.ok) return r; categories = r.value; }
    Object.assign(errors, publishBlocks(reviewNotes(def, { title, data }, { publishedCategories: categories.map((c) => ({ key: c.key, label: c.label })) })));
  }
  return { ok: true, value: { data, errors } };
}
