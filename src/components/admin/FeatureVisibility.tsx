import type { FeatureView } from "@/lib/cms/feature-visibility";

/** Three separate answers (finding 17): what the preview uses, what is public, and whether visitors can open it right now. */
export function FeatureVisibility({ view, editHref, editLabel }: { view: FeatureView; editHref?: string; editLabel?: string }) {
  return (
    <section className="adm-card" aria-labelledby={`fv-${view.feature}`} data-feature-visibility={view.feature} data-effective={view.effective ? "visible" : "hidden"}>
      <h2 id={`fv-${view.feature}`}>{view.feature === "finder" ? "Experience Finder" : "Inside the Build"}: what is public?</h2>
      <dl style={{ margin: 0, display: "grid", gap: 8 }}>
        <div><dt><strong>1. What the preview uses</strong> (a simulation, not the public page)</dt><dd data-fv="preview" style={{ margin: 0 }}>{view.previewUses}</dd></div>
        <div><dt><strong>2. Public configuration</strong></dt><dd data-fv="config" data-state={view.config} style={{ margin: 0 }}>{view.configLabel}</dd></div>
        <div><dt><strong>3. Public switch</strong></dt><dd data-fv="switch" data-state={view.switch} style={{ margin: 0 }}>{view.switchLabel}</dd></div>
        <div><dt><strong>Result for visitors</strong></dt><dd data-fv="effective" style={{ margin: 0 }}><span className="adm-badge" data-s={view.effective ? "published" : "draft"}>{view.effectiveLabel}</span></dd></div>
      </dl>
      {view.reasons.length > 0 && <ul style={{ margin: "10px 0 0", paddingLeft: 18 }} data-fv-reasons>{view.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
      {editHref && !view.effective && <p style={{ marginTop: 10 }}><a className="adm-btn" href={editHref} data-fv-fix>{editLabel ?? "Open the editor"}</a></p>}
    </section>
  );
}
