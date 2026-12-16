import Link from "next/link";
import type { Comparison } from "@/lib/cms/compare";

const KIND: Record<string, string> = { text: "Text", media: "Media", links: "Relationships", list: "Lists", setting: "Settings" };

/** Draft versus live: what publishing the saved working copy would change for visitors. Rendered on the server from saved data. */
export function ComparePanel({ comparison, open, liveVersion, draftVersion }: { comparison: Comparison | null; open: boolean; liveVersion: number | null; draftVersion: number }) {
  if (!comparison) return (
    <section className="adm-card" data-compare="none"><h2>Draft and live</h2><p className="adm-hint" style={{ marginTop: 8 }}>There is no published version yet, so there is nothing to compare. Publishing puts the saved draft on the public site.</p></section>
  );
  const c = comparison;
  return (
    <section className="adm-card" data-compare={c.identical ? "identical" : "different"} id="compare">
      <h2>Draft and live</h2>
      {c.identical ? <p className="adm-hint" style={{ marginTop: 8 }}>The saved working copy and the live version are the same{liveVersion !== draftVersion ? " in everything visitors can see" : ""}.</p> : (
        <>
          <p className="adm-hint" style={{ marginTop: 8 }}>Publishing the saved working copy would change {c.changes.length} thing{c.changes.length === 1 ? "" : "s"} for visitors: {Object.entries(c.counts).filter(([, n]) => n).map(([k, n]) => `${n} in ${KIND[k].toLowerCase()}`).join(", ")}.</p>
          <details open={open} style={{ marginTop: 8 }}>
            <summary className="adm-btn adm-btn-sm" style={{ display: "inline-flex" }}>Compare with the live version</summary>
            <ul className="cmp-list">
              {c.changes.map((ch) => (
                <li key={ch.field} data-kind={ch.kind} data-field={ch.field}>
                  <p className="cmp-label"><a href={`#f-${ch.field}`}>{ch.label}</a> <span className="adm-badge">{KIND[ch.kind]}</span></p>
                  {ch.added || ch.removed ? (
                    <>
                      {ch.added && ch.added.length > 0 && <p className="cmp-add">Added: {ch.added.join(", ")}</p>}
                      {ch.removed && ch.removed.length > 0 && <p className="cmp-del">Removed: {ch.removed.join(", ")}</p>}
                      {ch.reordered && <p className="cmp-note">Same items, different order.</p>}
                    </>
                  ) : (
                    <dl className="cmp-pair"><dt>Live</dt><dd className="cmp-del">{ch.before}</dd><dt>Draft</dt><dd className="cmp-add">{ch.after}</dd></dl>
                  )}
                </li>
              ))}
            </ul>
          </details>
        </>
      )}
      <p className="adm-help" style={{ marginTop: 8 }}>Compares the last saved working copy. Staff-only fields are never part of the live version.</p>
    </section>
  );
}

export interface UsedByRow { id: string; type: string; typeLabel: string; title: string; status: string; fields: string[]; live: boolean }
/** Where this record is used: the records that link to it (by identity, or by its current slug). */
export function UsedByPanel({ rows, complete, label }: { rows: UsedByRow[]; complete: boolean; label: string }) {
  return (
    <section className="adm-card" data-used-by>
      <h2>Where this is used</h2>
      {!complete && <p className="adm-alert adm-alert-warn" role="status" style={{ marginTop: 8 }}>The other records could not all be read, so this list may be incomplete.</p>}
      {rows.length === 0 ? <p className="adm-hint" style={{ marginTop: 8 }}>{complete ? `No other record links to this ${label}.` : "Nothing found so far."}</p> : (
        <ul style={{ listStyle: "none", margin: "10px 0 0", padding: 0, display: "grid", gap: 8 }}>
          {rows.slice(0, 30).map((r) => (
            <li key={r.id}><Link href={`/admin/content/${r.type}/${r.id}`}>{r.title}</Link> <span className="adm-badge" data-s={r.status}>{r.status}</span><span className="adm-help" style={{ display: "block" }}>{r.typeLabel} · {r.fields.join(", ")}{r.live ? " · on the live site" : " · working copy only"}</span></li>
          ))}
          {rows.length > 30 && <li className="adm-help">and {rows.length - 30} more</li>}
        </ul>
      )}
    </section>
  );
}
