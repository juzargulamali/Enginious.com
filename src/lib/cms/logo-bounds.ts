import "server-only";
import sharp from "sharp";
import type { supabaseUser } from "@/lib/supabase/server";
import { parseLogoDisplay, type LogoBounds, type LogoDisplay } from "@/lib/client-logo";
import { MEDIA_ID } from "./schema";

type Sb = NonNullable<Awaited<ReturnType<typeof supabaseUser>>>;

/** Alpha at or below this counts as transparent. Soft shadows and anti-aliased edges are above it, so they are kept. */
const ALPHA_VISIBLE = 2;
/** Every side of the measured box is widened by this much (fraction of the picture, at least one pixel), so the edge is never touched. */
const SAFETY = 0.004;

export type Measure = { ok: true; bounds: LogoBounds; margin: number } | { ok: false; reason: "missing" | "builtin" | "unreadable" | "no-alpha" | "empty" | "animated" };

/**
 * Where the visible artwork of a logo is, measured ONCE from a stored derivative (never from the private original) and saved with the
 * client's display settings. Only genuinely transparent pixels count as margin: a white pixel is artwork, a semi-transparent shadow is
 * artwork. A picture without a transparency channel, or that is not transparent anywhere, has no margin to remove (`no-alpha`).
 * `margin` is the share of the picture that would be removed (0 to 1).
 */
export async function measureMedia(sb: Sb, id: string): Promise<Measure> {
  if (!MEDIA_ID.test(id)) return { ok: false, reason: "missing" };
  const { data: m, error } = await sb.from("media_assets").select("id,kind,visibility,storage_path,variants,width,height").eq("id", id).maybeSingle();
  if (error || !m) return { ok: false, reason: error ? "unreadable" : "builtin" };
  if (m.kind === "document" || !m.width || !m.height) return { ok: false, reason: "missing" };
  const widths = ((m.variants as number[] | null)?.length ? (m.variants as number[]) : [480, 960, 1600]).slice().sort((a, b) => a - b);
  const w = widths.find((x) => x >= 480) ?? widths[widths.length - 1];
  try {
    const dl = await sb.storage.from(m.visibility === "private" ? "private" : "media").download(`${m.storage_path}-${w}.webp`);
    if (dl.error || !dl.data) return { ok: false, reason: "unreadable" };
    const buf = Buffer.from(await dl.data.arrayBuffer());
    // An animated picture is never measured: only its first frame could be looked at, and the artwork may move in later frames,
    // so a first-frame box could crop them. It is always shown whole (see resolveLogo: no measurement, no adjustment).
    const meta = await sharp(buf, { limitInputPixels: 40_000_000, animated: true }).metadata();
    if ((meta.pages ?? 1) > 1) return { ok: false, reason: "animated" };
    if (!meta.hasAlpha) return { ok: false, reason: "no-alpha" };
    const { data, info } = await sharp(buf, { limitInputPixels: 40_000_000 }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let x0 = info.width, y0 = info.height, x1 = -1, y1 = -1;
    for (let y = 0; y < info.height; y++) {
      const row = y * info.width * 4;
      for (let x = 0; x < info.width; x++) if (data[row + x * 4 + 3] > ALPHA_VISIBLE) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    if (x1 < 0) return { ok: false, reason: "empty" };
    const px = 1 / Math.min(info.width, info.height);
    const sx = Math.max(SAFETY, px), sy = Math.max(SAFETY, px);
    const bx0 = Math.max(0, x0 / info.width - sx), by0 = Math.max(0, y0 / info.height - sy), bx1 = Math.min(1, (x1 + 1) / info.width + sx), by1 = Math.min(1, (y1 + 1) / info.height + sy);
    const r = (n: number) => Math.round(n * 10000) / 10000;
    const bounds: LogoBounds = { key: m.storage_path as string, w: m.width as number, h: m.height as number, x0: r(bx0), y0: r(by0), x1: r(bx1), y1: r(by1) };
    return { ok: true, bounds, margin: Math.max(0, 1 - (bounds.x1 - bounds.x0) * (bounds.y1 - bounds.y0)) };
  } catch { return { ok: false, reason: "unreadable" }; }
}

/**
 * Before a client is saved: the measured visible areas in its display settings are never taken on trust. They are measured again here
 * from the stored files, so a replaced logo can never keep the old file's measurement and nothing a browser sends can crop artwork.
 */
export async function remeasureDisplay(sb: Sb, raw: unknown, logoId: string | undefined, darkId: string | undefined): Promise<LogoDisplay | undefined> {
  const { value } = parseLogoDisplay(raw);
  if (!value) return undefined;
  const wants = (v: "logo" | "dark") => (v === "dark" && value.separate && value.dark ? value.dark : value.main).trim !== "off";
  const bounds: NonNullable<LogoDisplay["bounds"]> = {};
  for (const [v, id] of [["logo", logoId], ["dark", darkId]] as const) {
    if (!id || !wants(v)) continue;
    const m = await measureMedia(sb, id);
    if (m.ok) bounds[v] = m.bounds;
  }
  const out: LogoDisplay = { ...value, bounds: bounds.logo || bounds.dark ? bounds : undefined };
  if (!out.bounds) delete out.bounds;
  return parseLogoDisplay(out).value;
}
