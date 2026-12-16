import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaffPage } from "@/lib/cms/auth";
import { supabaseUser } from "@/lib/supabase/server";
import { publicUrl, variantUrl } from "@/lib/media";
import { loadUsageItems, type MediaRow } from "@/lib/cms/media-list";
import { mediaLimits } from "@/lib/cms/media-limits";
import { KIND_LABEL, mediaUsage, usesOf, type MediaUse } from "@/lib/cms/media-usage";
import { TYPE_DEFS, typeDef } from "@/lib/cms/schema";
import { MediaEditor } from "@/components/admin/MediaEditor";

export const metadata: Metadata = { title: "Media" };

export default async function MediaDetail({ params }: { params: Promise<{ id: string }> }) {
  await requireStaffPage();
  const { id } = await params;
  const sb = await supabaseUser();
  if (!sb || !/^[a-z0-9-]{1,80}$/.test(id)) notFound();
  const { data } = await sb.from("media_assets").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const m = data as MediaRow;
  const isDoc = m.kind === "document";

  // Where it is used: the schema-aware index (record, field, live or draft). The database's own reference check is asked as well
  // and anything only it knows about is added, so the list always agrees with what blocks a delete.
  const [index, refs, limits] = await Promise.all([loadUsageItems(), sb.rpc("cms_media_references", { p_id: id }), mediaLimits(sb)]);
  const uses: MediaUse[] = [...usesOf(mediaUsage(index.items, TYPE_DEFS, [id]), id)];
  for (const r of (refs.data ?? []) as { item_id: string; type: string; slug: string; title: string; in_published: boolean }[]) {
    if (!uses.some((u) => u.itemId === r.item_id)) uses.push({ itemId: r.item_id, type: r.type, typeLabel: typeDef(r.type)?.label ?? r.type, title: r.title, slug: r.slug, status: "", field: "", fieldLabel: "Field not identified", where: r.in_published ? "live" : "draft" });
  }

  // Possible duplicates: the same fingerprint when the database stores one, else the same processed size and dimensions.
  const dup = new Map<string, { id: string; title: string }>();
  const take = (rows: unknown) => { for (const r of (rows ?? []) as { id: string; title: string | null; alt: string }[]) if (r.id !== id) dup.set(r.id, { id: r.id, title: r.title || r.alt || r.id }); };
  if (m.content_hash) take((await sb.from("media_assets").select("id,title,alt").eq("content_hash", m.content_hash).limit(6)).data);
  if (m.bytes && (isDoc || (m.width && m.height))) {
    let q = sb.from("media_assets").select("id,title,alt").eq("bytes", m.bytes).limit(6);
    q = isDoc ? q.eq("kind", "document") : q.neq("kind", "document").eq("width", m.width!).eq("height", m.height!);
    take((await q).data);
  }

  let preview: string | null = null;
  if (m.visibility === "public" && !isDoc) preview = variantUrl(m, 960);
  else if (m.visibility === "private" && !isDoc) {
    const widths: number[] = m.variants ?? [];
    const w = widths.find((x) => x >= 960) ?? widths[widths.length - 1];
    const s = w ? await sb.storage.from("private").createSignedUrl(`${m.storage_path}-${w}.webp`, 300) : null;
    preview = s?.data?.signedUrl ?? null;
  }
  const docUrl = isDoc && m.visibility === "public" ? publicUrl("documents", m.storage_path) : null;
  return (
    <>
      <div className="adm-head"><div><p className="adm-crumbs"><Link href="/admin">Dashboard</Link> / <Link href="/admin/media">Media library</Link> / {m.title || m.id}</p><h1>{m.title || m.alt || m.id}</h1><p className="adm-mono adm-help">{m.id} · {KIND_LABEL[m.kind] ?? m.kind} · {m.visibility === "private" ? "Private" : "Public"}</p></div></div>
      <MediaEditor media={m} preview={preview} docUrl={docUrl} uses={uses} usageKnown={index.complete} duplicates={[...dup.values()].slice(0, 5)} limits={limits} />
    </>
  );
}
