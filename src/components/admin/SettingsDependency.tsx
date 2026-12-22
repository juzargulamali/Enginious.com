import Link from "next/link";
import type { FieldChange } from "@/lib/cms/compare";
import type { ListChange } from "@/lib/cms/settings-dependency";

/** What publishing Site settings would do, seen from a page that edits one list inside it (tags or industries). Read-only: publishes nothing. */
export function SettingsDependency({ settingsId, listName, noun, listChanges, unrelated, affected, settingsPublished, complete }: {
  settingsId: string; listName: string; noun: string; listChanges: ListChange[]; unrelated: FieldChange[]; affected: { id: string; title: string }[]; settingsPublished: boolean; complete: boolean;
}) {
  const nothing = !listChanges.length && !unrelated.length;
  return (
    <section className="adm-card" data-settings-dependency aria-label="Site settings dependency">
      <h2 className="adm-h2" style={{ marginTop: 0 }}>Before this reaches visitors</h2>
      <p>The {listName} live inside Site settings. They go live only when an administrator or editor publishes Site settings; nothing here publishes automatically, and publishing Site settings does not publish any {noun.replace(/s$/, "")} edits.</p>
      {!complete && <p className="adm-alert adm-alert-warn" role="status">Part of the data could not be read, so the lists below may be incomplete. Open the comparison before relying on them.</p>}
      {!settingsPublished && <p className="adm-help" data-sd-unpublished>Site settings has never been published, so visitors currently see the built-in {listName} for the whole site.</p>}
      {nothing ? <p data-sd-none>The working {listName} match what visitors see. Nothing is waiting.</p> : <>
        <h3 className="adm-h3">Changed in the {listName} ({listChanges.length})</h3>
        {listChanges.length ? <ul data-sd-list>{listChanges.map((c) => <li key={c.key}>{c.what === "renamed" ? `Renamed "${c.from}" to "${c.label}"` : `${c.label}: ${c.what}`}</li>)}</ul> : <p className="adm-help">No change to the {listName} themselves.</p>}
        <h3 className="adm-h3">{noun[0].toUpperCase() + noun.slice(1)} that use a changed entry ({affected.length})</h3>
        {affected.length ? <ul data-sd-affected>{affected.slice(0, 30).map((a) => <li key={a.id}><Link href={`/admin/content/${noun === "technologies" ? "technology" : "project"}/${a.id}`}>{a.title}</Link></li>)}{affected.length > 30 && <li>and {affected.length - 30} more</li>}</ul> : <p className="adm-help">None of the working {noun} uses a changed entry.</p>}
        <h3 className="adm-h3">Other pending Site settings changes that would publish at the same time ({unrelated.length})</h3>
        {unrelated.length ? <ul data-sd-unrelated>{unrelated.map((c) => <li key={c.field}>{c.label}</li>)}</ul> : <p className="adm-help" data-sd-no-unrelated>None. Only the {listName} would change.</p>}
        {unrelated.length > 0 && <p className="adm-alert adm-alert-warn" role="status">Publishing Site settings publishes every change above, not only the {listName}. Review them first.</p>}
      </>}
      <p><Link className="adm-btn adm-btn-primary" href={`/admin/content/setting/${settingsId}?compare=1`} data-sd-compare>Review the Site settings changes</Link></p>
    </section>
  );
}
