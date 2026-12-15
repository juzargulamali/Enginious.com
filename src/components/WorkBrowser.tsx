"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { Region3 } from "@/content/projects";
import { sectorKey, sectorOptions } from "@/lib/listing";
import { useContent } from "./ContentProvider";
import { PreviewProvider } from "./video/PreviewProvider";
import { CardMedia } from "./video/CardMedia";

const REGION_LABEL: Record<Region3 | "all", string> = { all: "All regions", uae: "UAE", ksa: "Saudi Arabia", international: "International" };

/** Only filters supported by the content: region, sector and technology (technology only where recorded). */
export function WorkBrowser() {
  const { projects: PROJECTS, techBySlug } = useContent();
  const [region, setRegion] = useState<Region3 | "all">("all");
  const [sector, setSector] = useState<string>("all");
  // One comparison key per sector (case and spacing ignored) for both the options and the filter, with a readable label.
  const sectors = useMemo(() => sectorOptions(PROJECTS.map((p) => p.sector)), [PROJECTS]);
  const list = PROJECTS.filter((p) => (region === "all" || p.region === region) && (sector === "all" || sectorKey(p.sector) === sector));
  const filtered = region !== "all" || sector !== "all";
  const reset = () => { setRegion("all"); setSector("all"); };

  return (
    <>
      <div style={{ display: "grid", gap: 14, margin: "2rem 0" }}>
        <div role="group" aria-label="Filter by region" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {(Object.keys(REGION_LABEL) as (Region3 | "all")[]).map((r) => (
            <button key={r} type="button" className="chip" aria-pressed={region === r} onClick={() => setRegion(r)}>{REGION_LABEL[r]}</button>
          ))}
        </div>
        <div role="group" aria-label="Filter by sector" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="chip" aria-pressed={sector === "all"} onClick={() => setSector("all")}>All sectors</button>
          {sectors.map((s) => (
            <button key={s.key} type="button" className="chip" aria-pressed={sector === s.key} onClick={() => setSector(s.key)}>{s.label}</button>
          ))}
        </div>
      </div>
      <p className="muted" role="status" style={{ marginBottom: 16 }}>{list.length} project{list.length === 1 ? "" : "s"}{filtered && list.length > 0 && <> · <button type="button" className="accent" style={{ background: "none", border: 0, padding: 0, font: "inherit", cursor: "pointer" }} onClick={reset}>Clear filters</button></>}</p>
      {list.length === 0 && (
        <div className="panel" style={{ padding: "clamp(20px, 3vw, 32px)", display: "grid", gap: 12, justifyItems: "start" }} data-empty>
          <h2 style={{ fontSize: "1.3rem" }}>{PROJECTS.length === 0 ? "Projects are being added." : "No projects match these filters."}</h2>
          {PROJECTS.length > 0 && <p className="muted">There is no {sectors.find((s) => s.key === sector)?.label ?? ""} work listed for {REGION_LABEL[region] === "All regions" ? "any region" : REGION_LABEL[region]} yet. Try another combination, or see everything.</p>}
          {PROJECTS.length > 0 ? <button type="button" className="btn" onClick={reset}>Show all {PROJECTS.length} projects</button> : <Link href="/contact" className="btn">Tell us about your project →</Link>}
        </div>
      )}
      <PreviewProvider>
      <ul className="tech-grid" style={{ ["--min" as string]: "300px" }}>
        {list.map((p) => (
          <li key={p.slug} id={p.slug} className="panel tech-item" style={{ padding: 14 }} data-vcard>
            <CardMedia id={`work-${p.slug}`} title={p.title} video={p.video} cover={p.cover} media={p.media} panel={{ eyebrow: p.sector || undefined, text: p.location || p.title }} />
            <p className="eyebrow" style={{ marginTop: 14 }}>{p.location} · {p.year}</p>
            <h3 style={{ marginTop: 6 }}><Link href={`/work/${p.slug}`}>{p.title}</Link></h3>
            {p.client && <p className="muted" style={{ fontSize: "0.85rem", marginTop: 4 }}>Client: {p.client}</p>}
            <p className="muted" style={{ marginTop: 8, fontSize: "0.92rem" }}>{p.summary}</p>
            {p.technologies.length > 0 && (
              <p style={{ marginTop: 10, display: "flex", gap: 6, flexWrap: "wrap" }}>
                {p.technologies.map((s) => {
                  const t = techBySlug(s);
                  if (!t) return null;
                  return <Link key={s} href={`/technologies/${s}`} className="chip" style={{ minHeight: 28, padding: "0 .6rem", fontSize: ".76rem" }}>{t.name}</Link>;
                })}
              </p>
            )}
            <div style={{ marginTop: "auto", paddingTop: 14 }}>
              <Link href={`/work/${p.slug}`} className="accent">{p.caseStudy ? "Read case study →" : "View project →"}</Link>
            </div>
          </li>
        ))}
      </ul>
      </PreviewProvider>
    </>
  );
}
