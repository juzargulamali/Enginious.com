"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ClientNode, type LogoAsset } from "@/components/ClientLogo";
import { measureLogo } from "@/app/(admin)/admin/actions/media";
import {
  BACKGROUNDS, DEFAULT_SETTINGS, FORMATS, PAD_MAX, PAD_MIN, SIZE_DEFAULT, SIZE_MAX, SIZE_MIN, SIZE_STEP, artSize, assetKey, classify, defaultDisplay, parseLogoDisplay, pickVariant, reconcileBounds, resolveLogo, thinWarning,
  type LogoBounds, type LogoDisplay, type LogoSettings, type Mode, type Variant,
} from "@/lib/client-logo";
import type { MediaOption } from "./types";

const FORMAT_LABEL: Record<string, string> = { auto: "Automatic (recommended)", portrait: "Portrait", square: "Square / emblem", landscape: "Landscape", wide: "Extra-wide" };
const SHAPE_LABEL: Record<string, string> = { portrait: "portrait", square: "square or emblem", landscape: "landscape", wide: "extra-wide wordmark" };
const BG_LABEL: Record<string, { name: string; hint: string }> = {
  auto: { name: "Automatic", hint: "The website's normal look; uses the dark-background logo when there is one" },
  transparent: { name: "Transparent", hint: "No backing; the normal container shows through" },
  white: { name: "White", hint: "A clean white backing, for dark artwork (uses the standard logo)" },
  light: { name: "Light grey", hint: "A subtle light backing (uses the standard logo)" },
  dark: { name: "Dark", hint: "A dark backing, for light artwork" },
};
const HPOS = ["left", "center", "right"] as const, VPOS = ["top", "middle", "bottom"] as const;
const POS_NAME: Record<string, string> = { left: "left", center: "centre", right: "right", top: "top", middle: "middle", bottom: "bottom" };

// Generic demonstration shapes for "with neighbouring logos". They are drawn here, say "SAMPLE", and stand for no client.
const sample = (w: number, h: number, body: string): LogoAsset => ({ src: "", url: `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${body}</svg>`)}`, widths: [w], width: w, height: h, alt: "Sample logo, for comparison only" });
const SAMPLES: { name: string; asset?: LogoAsset }[] = [
  { name: "Sample client", asset: sample(600, 200, `<rect x="4" y="4" width="592" height="192" rx="30" fill="#2a7f62"/><text x="300" y="130" text-anchor="middle" font-family="sans-serif" font-size="80" font-weight="700" fill="#fff">SAMPLE</text>`) },
  { name: "Sample name only" },
  { name: "Sample emblem", asset: sample(300, 300, `<circle cx="150" cy="150" r="140" fill="#0e7490"/><circle cx="150" cy="150" r="90" fill="none" stroke="#fff" stroke-width="16"/>`) },
];

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

/** One range slider with minus, plus and a typed value, all kept in step. */
function Stepper({ id, label, min, max, step, value, unit, onChange, auto }: { id: string; label: string; min: number; max: number; step: number; value: number; unit: string; onChange: (n: number) => void; auto?: boolean }) {
  return (
    <div className="adm-logo-step" role="group" aria-label={label}>
      <button type="button" className="adm-btn adm-btn-sm" aria-label={`Decrease ${label.toLowerCase()}`} onClick={() => onChange(clamp(value - step, min, max))} disabled={value <= min}>−</button>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={label} aria-valuetext={`${value}${unit}`} />
      <button type="button" className="adm-btn adm-btn-sm" aria-label={`Increase ${label.toLowerCase()}`} onClick={() => onChange(clamp(value + step, min, max))} disabled={value >= max}>+</button>
      <input type="number" className="adm-logo-num" min={min} max={max} step={step} value={value} aria-label={`${label} (${unit})`} onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n)) onChange(clamp(Math.round(n / step) * step, min, max)); }} />
      <span className="adm-muted">{unit}{auto ? " (automatic)" : ""}</span>
    </div>
  );
}

export function LogoDisplayField({ value, onChange, media, logoId, darkId, name, relationship, savedVersion, error }: {
  value: unknown; onChange: (v: unknown) => void; media: MediaOption[]; logoId?: string; darkId?: string; name: string; relationship?: string; savedVersion?: number; error?: string;
}) {
  const uid = useId();
  const d: LogoDisplay = useMemo(() => parseLogoDisplay(value).value ?? defaultDisplay(), [value]);
  const [mode, setMode] = useState<Mode>("desktop");
  const [state, setState] = useState<"normal" | "hover" | "selected">("normal");
  const [neighbours, setNeighbours] = useState(false);
  const [editing, setEditing] = useState<Variant>("logo");
  const [measured, setMeasured] = useState<Record<string, { bounds: LogoBounds | null; margin: number; reason: string }>>({});
  const asked = useRef(new Set<string>());
  const tried = useRef("");
  const [attached, setAttached] = useState<Partial<Record<Variant, number>>>({}); // slot -> the saved version at which a measurement was put into the form

  const std = logoId ? media.find((m) => m.id === logoId) : undefined, dark = darkId ? media.find((m) => m.id === darkId) : undefined;
  const asAsset = (m?: MediaOption): LogoAsset | undefined => (m && m.src && m.width && m.height && m.widths?.length ? { src: m.src, widths: m.widths, width: m.width, height: m.height, alt: m.alt || m.title || "Logo" } : undefined);
  const stdAsset = asAsset(std), darkAsset = asAsset(dark);
  const hasStd = !!logoId, hasDark = !!darkId;

  // Measure the visible artwork of each chosen logo once (read only). The answer is kept per FILE, so a late answer can only ever be
  // used for the file it belongs to, never for a logo chosen afterwards. The server measures again when the record is saved.
  useEffect(() => {
    for (const id of [logoId, darkId]) {
      if (!id || asked.current.has(id)) continue;
      asked.current.add(id);
      void measureLogo(id).then((r) => setMeasured((m) => ({ ...m, [id]: r.ok ? r.data : { bounds: null, margin: 0, reason: "unreadable" } })), () => setMeasured((m) => ({ ...m, [id]: { bounds: null, margin: 0, reason: "unreadable" } })));
    }
  }, [logoId, darkId]);

  // Keep the stored measurements of the form in step with the CURRENT files and settings (derived, so nothing can go stale):
  //  - a measurement is wanted only while that logo's transparent-space setting is not Off, the file is not animated and a usable
  //    measurement of this very file exists (large empty border under Automatic; any under On);
  //  - one that belongs to another file, to a removed logo or to a switched-off setting is dropped;
  //  - an unchanged record that already holds the right measurement is never touched (the server omits it only where it is not wanted).
  useEffect(() => {
    const cur = parseLogoDisplay(value).value;
    const r = reconcileBounds(cur, { logo: { id: logoId, measured: logoId ? measured[logoId] : undefined }, dark: { id: darkId, measured: darkId ? measured[darkId] : undefined } });
    if (!r.changed) return;
    const out = parseLogoDisplay({ ...(cur ?? defaultDisplay()), bounds: r.bounds }).value;
    const sig = JSON.stringify([cur ?? null, out ?? null]);
    if (tried.current === sig) return; // never push the same correction twice (a value the parser refuses cannot loop)
    tried.current = sig;
    onChange(out);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- records which measurement is waiting to be saved; guarded by `changed`
    if (r.added.length) setAttached((a) => ({ ...a, ...Object.fromEntries(r.added.map((v) => [v, savedVersion ?? 0])) }));
  }, [value, measured, logoId, darkId, onChange, savedVersion]);
  const result = (id?: string) => (id ? measured[id] : undefined);

  const bothAndSeparate = hasStd && hasDark && d.separate;
  const shown: Variant | undefined = bothAndSeparate ? editing : pickVariant(d, hasStd, hasDark);
  const asset = shown === "dark" ? darkAsset : stdAsset;
  const settings: LogoSettings = shown === "dark" && d.separate && d.dark ? d.dark : d.main;
  // The preview display: the saved settings, with the measurement of the CURRENT files (so it matches what saving will store).
  const previewDisplay: LogoDisplay = { ...d, bounds: { ...(result(logoId)?.bounds ? { logo: result(logoId)!.bounds! } : {}), ...(result(darkId)?.bounds ? { dark: result(darkId)!.bounds! } : {}) } };
  const resolved = asset && shown ? resolveLogo(previewDisplay, shown, asset) : undefined;
  const mres = result(shown === "dark" ? darkId : logoId);

  // --- changing settings: always through the same parser the server uses, so the field can never hold anything the server would refuse
  const commit = (next: LogoDisplay) => onChange(parseLogoDisplay(next).value);
  const editTarget: "main" | "dark" = shown === "dark" && d.separate ? "dark" : "main";
  const patch = (p: Partial<LogoSettings>) => {
    if (editTarget === "dark") commit({ ...d, dark: { ...(d.dark ?? d.main), ...p } });
    else commit({ ...d, main: { ...d.main, ...p } });
  };
  const reset = (keys: (keyof LogoSettings)[]) => { const p: Partial<LogoSettings> = {}; for (const k of keys) (p as Record<string, unknown>)[k] = DEFAULT_SETTINGS[k]; patch(p); };
  const resetAll = () => onChange(undefined); // display settings only: never the logos, approvals, projects or publishing

  const active = resolved?.settings ?? settings;
  const aspectNat = asset ? asset.width / asset.height : 0;
  const px = resolved ? artSize(mode, resolved.shape, resolved.aspect, resolved.size, active.pad) : undefined;
  const thin = resolved ? thinWarning(resolved.shape, resolved.aspect, resolved.size, active.pad) : null;
  const bgWarn = (active.bg === "white" || active.bg === "light") && shown === "dark";
  const lightLogoOnLight = (active.bg === "white" || active.bg === "light") && hasDark && !d.separate;

  return (
    <div className="adm-logo" data-logo-manager data-field="logo_display">
      <div className="adm-logo-head"><h3 id={`${uid}-h`}>Logo display</h3><button type="button" className="adm-btn adm-btn-sm" onClick={resetAll} disabled={!parseLogoDisplay(value).value} data-logo-reset-all>Reset to automatic</button></div>
      <p className="adm-help">Automatic fitting is already on. It keeps the logo&apos;s proportions, centres it and gives it room. Use these controls only if a logo looks too small, too large or badly placed in the preview. Nothing here changes the uploaded file or gives permission to show a logo.</p>
      {error && <p className="adm-err" role="alert">{error}</p>}

      {bothAndSeparate && (
        <div className="adm-logo-seg" role="radiogroup" aria-label="Which logo to adjust">
          {(["logo", "dark"] as const).map((v) => <button key={v} type="button" role="radio" aria-checked={editing === v} className="adm-btn adm-btn-sm" onClick={() => setEditing(v)}>{v === "logo" ? "Standard logo" : "Dark-background logo"}</button>)}
        </div>
      )}

      {/* ---- the live preview */}
      <section className="adm-logo-preview" aria-label="Live preview">
        <div className="adm-logo-bar">
          <div className="adm-logo-seg" role="radiogroup" aria-label="Preview size">
            {(["desktop", "tablet", "mobile"] as const).map((m) => <button key={m} type="button" role="radio" aria-checked={mode === m} className="adm-btn adm-btn-sm" onClick={() => setMode(m)} data-preview-mode={m}>{m[0].toUpperCase() + m.slice(1)}</button>)}
          </div>
          <div className="adm-logo-seg" role="radiogroup" aria-label="Preview state">
            {(["normal", "hover", "selected"] as const).map((s) => <button key={s} type="button" role="radio" aria-checked={state === s} className="adm-btn adm-btn-sm" onClick={() => setState(s)} data-preview-state={s}>{s === "selected" ? "Selected" : s[0].toUpperCase() + s.slice(1)}</button>)}
          </div>
          <label className="adm-check"><input type="checkbox" checked={neighbours} onChange={(e) => setNeighbours(e.target.checked)} /><span>With neighbouring logos</span></label>
        </div>
        <div className="cl-stage" data-mode={mode} data-logo-stage style={{ maxWidth: mode === "mobile" ? 360 : mode === "tablet" ? 560 : undefined }}>
          <ul className="cl-stage-row" aria-label="Preview">
            {neighbours && <li><ClientNode tag="span" name={SAMPLES[0].name} asset={SAMPLES[0].asset} /></li>}
            {neighbours && <li><ClientNode tag="span" name={SAMPLES[1].name} /></li>}
            <li><ClientNode tag="span" name={name} asset={asset} display={previewDisplay} variant={shown ?? "logo"} state={state} relationship={relationship} data-preview-node /></li>
            {neighbours && <li><ClientNode tag="span" name={SAMPLES[2].name} asset={SAMPLES[2].asset} /></li>}
          </ul>
        </div>
        {!hasStd && !hasDark && <p className="adm-help" data-logo-empty>No logo chosen. The website shows the name as text, as above. Choose a logo above to fit it here.</p>}
        {(hasStd || hasDark) && !asset && <p className="adm-err" role="alert">This logo is private in Media, or its picture could not be read, so it cannot be previewed or shown to visitors. Open it in Media and set Visibility to Public.</p>}
        {neighbours && <p className="adm-help">Grey-green and teal samples are demonstration shapes drawn for comparison only. They are not clients.</p>}
        {shown && attached[shown] === (savedVersion ?? 0) && active.trim !== "off" && mres?.bounds && <p className="adm-alert adm-alert-info" role="status" data-logo-measured>This logo has a large empty border, so the website will ignore it. Press Save draft (then publish) to store the measurement and apply it.</p>}
        {resolved && resolved.limited && <p className="adm-alert adm-alert-info" role="status" data-logo-limited>The maximum available size has been reached ({resolved.maxSize}%). Any larger and part of the logo would be cut off, so it stays at {resolved.maxSize}%.</p>}
        {thin && <p className="adm-alert adm-alert-warn" role="status" data-logo-thin>This logo may appear too small to recognise on the website. Consider uploading an approved alternative logo with a more suitable layout. (As fitted, the artwork is about {Math.round(thin.w)} × {Math.round(thin.h)} px {thin.mode === "mobile" ? "on phones" : thin.mode === "tablet" ? "on tablets" : "on desktop"}. You can still publish; nothing is changed automatically.)</p>}
        {bgWarn && <p className="adm-alert adm-alert-warn" role="status">The dark-background logo is usually light-coloured, so it may be hard to see on a {active.bg === "white" ? "white" : "light grey"} backing. Choose Dark or Automatic, or use separate settings.</p>}
        {lightLogoOnLight && <p className="adm-help">With a white or light grey backing the standard logo is shown, not the dark-background one.</p>}
        {asset && <details className="adm-logo-info" data-logo-info><summary>Details</summary>
          <dl>
            <dt>Original size</dt><dd>{asset.width} × {asset.height} px{asset.width < 300 && asset.height < 150 ? " (low resolution: it may look soft; upload a larger file if you have one)" : ""}</dd>
            <dt>Proportion</dt><dd>{aspectNat.toFixed(2)} : 1, detected as {SHAPE_LABEL[classify(aspectNat)]}{resolved && resolved.trimmed ? `; ${resolved.aspect.toFixed(2)} : 1 after the transparent margin is ignored` : ""}</dd>
            <dt>Layout used</dt><dd>{resolved ? `${SHAPE_LABEL[resolved.shape]}${active.format === "auto" ? " (automatic)" : " (chosen)"}` : "-"}</dd>
            <dt>Shown size</dt><dd>{px ? `about ${Math.round(px.w)} × ${Math.round(px.h)} px at ${mode} size` : "-"}</dd>
            <dt>Which logo</dt><dd>{shown === "dark" ? "Dark-background logo" : "Standard logo"}{d.separate && hasDark ? " (own settings)" : ""}</dd>
            <dt>Transparent margin</dt><dd>{resolved?.trimmed ? `ignored (${Math.round((mres?.margin ?? 0) * 100)}% of the picture was empty)` : active.trim === "off" ? "not ignored (switched off)" : mres?.reason === "no-alpha" ? "none to ignore (the picture has no transparency)" : mres?.reason === "animated" ? "not ignored (animated picture: always shown whole)" : resolved?.trimNote === "no-margin" ? "none worth ignoring" : mres === undefined ? "measuring..." : mres.bounds ? "kept (automatic: not needed)" : "could not be measured, normal fitting is used"}</dd>
            <dt>File</dt><dd>{(shown === "dark" ? dark : std)?.id ?? "-"}{asset ? ` · ${assetKey(asset.src).slice(0, 40)}` : ""}</dd>
          </dl>
        </details>}
      </section>

      {/* ---- the everyday controls */}
      <div className="adm-field">
        <label htmlFor={`${uid}-size`}>Logo size</label>
        <Stepper id={`${uid}-size`} label="Logo size" min={SIZE_MIN} max={SIZE_MAX} step={SIZE_STEP} value={active.size} unit="%" onChange={(n) => patch({ size: n })} auto={active.size === SIZE_DEFAULT} />
        <div className="adm-actions"><button type="button" className="adm-btn adm-btn-sm adm-btn-ghost" onClick={() => reset(["size"])} disabled={active.size === SIZE_DEFAULT} data-logo-reset="size">Reset size</button><span className="adm-help">100% is the automatic size. It is measured against the automatic fit, and it stops when the logo would touch the edge.</span></div>
      </div>

      <fieldset className="adm-field adm-logo-bgs" data-logo-bg>
        <legend>Background behind the logo</legend>
        <div className="adm-logo-seg adm-logo-seg-wrap" role="radiogroup" aria-label="Background">
          {BACKGROUNDS.map((b) => <button key={b} type="button" role="radio" aria-checked={active.bg === b} className="adm-btn adm-btn-sm" title={BG_LABEL[b].hint} onClick={() => patch({ bg: b })}>{BG_LABEL[b].name}</button>)}
        </div>
        <p className="adm-help">{BG_LABEL[active.bg].hint}. Colours of the logo are never changed.</p>
      </fieldset>

      {/* ---- advanced */}
      <details className="adm-logo-adv" data-logo-advanced>
        <summary>Advanced adjustments</summary>
        <div className="adm-logo-advbody">
          <div className="adm-field">
            <label htmlFor={`${uid}-fmt`}>Logo format</label>
            <select id={`${uid}-fmt`} value={active.format} onChange={(e) => patch({ format: e.target.value as LogoSettings["format"] })}>
              {FORMATS.map((f) => <option key={f} value={f}>{f === "auto" && resolved ? `Automatic: ${SHAPE_LABEL[classify(resolved.aspect)]} (recommended)` : FORMAT_LABEL[f]}</option>)}
            </select>
            <p className="adm-help">Changes the shape of the space the logo is given. It never stretches the logo.</p>
          </div>

          <div className="adm-field">
            <span className="lbl" id={`${uid}-al`}>Alignment</span>
            <div className="adm-logo-grid" role="radiogroup" aria-labelledby={`${uid}-al`}>
              {VPOS.flatMap((v) => HPOS.map((h) => {
                const on = active.h === h && active.v === v;
                return <button key={`${v}${h}`} type="button" role="radio" aria-checked={on} aria-label={`${POS_NAME[v]} ${POS_NAME[h]}`} data-pos={`${v}-${h}`} onClick={() => patch({ h, v })}><i aria-hidden="true" /></button>;
              }))}
            </div>
            <div className="adm-actions"><button type="button" className="adm-btn adm-btn-sm adm-btn-ghost" onClick={() => reset(["h", "v"])} disabled={active.h === "center" && active.v === "middle"} data-logo-reset="alignment">Reset alignment</button><span className="adm-help">Placement inside the safe area; the logo cannot leave its container.</span></div>
          </div>

          <div className="adm-field">
            <label htmlFor={`${uid}-pad`}>Space around the logo</label>
            <Stepper id={`${uid}-pad`} label="Space around the logo" min={PAD_MIN} max={PAD_MAX} step={1} value={active.pad ?? 0} unit="px" onChange={(n) => patch({ pad: n })} auto={active.pad === undefined} />
            <div className="adm-actions"><button type="button" className="adm-btn adm-btn-sm adm-btn-ghost" onClick={() => reset(["pad"])} disabled={active.pad === undefined} data-logo-reset="padding">Reset padding</button><span className="adm-help">Extra breathing room at the standard desktop size; it scales down on smaller screens. It never changes the size of the container.</span></div>
          </div>

          <div className="adm-field" data-logo-trim>
            <span className="lbl" id={`${uid}-tr`}>Ignore excess transparent space</span>
            <div className="adm-logo-seg" role="radiogroup" aria-labelledby={`${uid}-tr`}>
              {([["auto", "Automatic"], ["on", "On"], ["off", "Off"]] as const).map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={active.trim === v} className="adm-btn adm-btn-sm" onClick={() => patch({ trim: v })}>{l}</button>)}
            </div>
            <p className="adm-help">{active.trim === "off" ? "Off: the whole picture is shown, including any empty border. The uploaded file is never changed." : "Some logo files have a large empty (transparent) border, which makes the logo look small. This treats only that empty border as not there. White areas, soft shadows and fine details are never removed, and the uploaded file is never changed."}
              {mres?.reason === "no-alpha" && " This picture has no transparency, so there is nothing to ignore."}
              {mres?.reason === "animated" && " This is an animated picture: it is always shown whole, so no later frame can be cut off."}
              {mres?.bounds && !resolved?.trimmed && active.trim === "auto" && " This logo has no large empty border."}
              {mres?.bounds && resolved?.trimmed && ` Ignoring ${Math.round(mres.margin * 100)}% empty space.`}
              {mres && !mres.bounds && mres.reason && mres.reason !== "no-alpha" && mres.reason !== "animated" && " This picture could not be measured; normal fitting is used."}
            </p>
          </div>

          {hasStd && hasDark && (
            <div className="adm-field">
              <label className="adm-check"><input type="checkbox" checked={d.separate} onChange={(e) => { const sep = e.target.checked; commit({ ...d, separate: sep, dark: sep ? (d.dark ?? { ...d.main }) : d.dark }); if (sep) setEditing("dark"); }} /><span>Use separate display settings for the dark-background logo</span></label>
              <p className="adm-help">Off: both logos share the settings above. On: the dark-background logo gets its own size, placement and format. Switching this off keeps both logos and returns to the shared settings.</p>
            </div>
          )}
        </div>
      </details>
    </div>
  );
}
