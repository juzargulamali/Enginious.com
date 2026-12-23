"use client";

import { placeYear } from "@/lib/projectMeta";
import Link from "next/link";
import { useRef, useState } from "react";
import { ClientNode, type LogoAsset } from "@/components/ClientLogo";
import { pickVariant } from "@/lib/client-logo";
import { useContent } from "@/components/ContentProvider";
import type { Client } from "@/content/clients";

/**
 * "Connected through experience": a field of client nodes joined by restrained neon paths. EVERY displayed name can be selected (click, tap,
 * arrow keys); one is active at a time and the panel underneath follows it. The panel shows the client's published related work (title,
 * location, year, link). For a name with no published, linked project it shows the name and one way on to all projects: no empty list, no apology, no
 * invented association, nothing from a working copy. Whether a link exists is decided upstream by the public resolver (lib/content/assemble.ts),
 * never here. Logos are shown only when an approved logo file is registered (natural proportions, never cropped or approximated).
 * Direct clients and agency partners are distinguished only for entries whose relationship is confirmed.
 * Phones: a swipeable strip with the panel underneath.
 */
export function ClientsField() {
  const { clients: ALL, projectBySlug, imageById } = useContent();
  // Clients the admin marked as featured come first; the CMS order is kept within each group.
  const CLIENTS = [...ALL.filter((c) => c.featured), ...ALL.filter((c) => !c.featured)];
  // The legend only names relationship kinds that are confirmed AND present, so nothing is implied about anyone else.
  const has = (...r: Client["relationship"][]) => CLIENTS.some((c) => r.includes(c.relationship));
  const related = CLIENTS.map((c) => c.projects.map(projectBySlug).filter((p) => !!p));
  const [picked, setSel] = useState<number | null>(null);
  const strip = useRef<HTMLUListElement>(null);
  if (CLIENTS.length === 0) return null;
  // Starts on a client that has work to show (Etihad Airways when it does); with no linked work anywhere, nothing is selected until the visitor chooses.
  const firstLinked = related.findIndex((r) => r.length > 0);
  const etihad = CLIENTS.findIndex((c, i) => c.id === "etihad" && related[i].length > 0);
  const sel = picked !== null && picked < CLIENTS.length ? picked : etihad >= 0 ? etihad : firstLinked;
  const stop = sel >= 0 ? sel : 0; // the one tab stop of the group
  const pick = (i: number) => setSel(i);
  const step = (d: number) => {
    const next = (stop + d + CLIENTS.length) % CLIENTS.length;
    setSel(next);
    strip.current?.querySelector<HTMLElement>(`[data-i="${next}"]`)?.focus();
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); step(1); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); step(-1); }
    else if (e.key === "Home") { e.preventDefault(); step(-stop); }
    else if (e.key === "End") { e.preventDefault(); step(CLIENTS.length - 1 - stop); }
  };
  // Which file is shown (the dark-background one unless a light backing is chosen) and how it is fitted come from lib/client-logo.ts, the
  // same code the CMS preview runs. Only a logo that is registered as public media can be shown; otherwise the name is.
  const logoOf = (x: Client): { asset?: LogoAsset; variant: "logo" | "dark" } => {
    const std = x.logo ? imageById(x.logo) : undefined, dark = x.logoDark ? imageById(x.logoDark) : undefined;
    const v = pickVariant(x.logoDisplay, !!std, !!dark);
    const a = v === "dark" ? dark : std;
    return { asset: a ? { src: a.src, widths: a.widths, width: a.width, height: a.height, alt: a.alt } : undefined, variant: v ?? "logo" };
  };

  return (
    <div className="cl">
      {(has("direct") || has("agency", "partner")) && (
        <p className="cl-legend" aria-hidden="true">{has("direct") && <><i className="d" /> Direct client</>}{has("agency", "partner") && <><i className="a" /> Agency or partner</>}</p>
      )}
      <div className="cl-field" data-trace-scope>
        <svg className="cl-paths" viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 150 C 140 40, 260 40, 400 150 S 660 260, 800 150 S 940 60, 1000 120" />
          <path d="M0 220 C 160 300, 300 290, 450 210 S 700 90, 860 200 S 960 270, 1000 230" opacity=".6" />
          <path d="M0 80 C 120 150, 240 160, 380 90 S 640 20, 780 90 S 930 170, 1000 60" opacity=".45" />
        </svg>
        <ul ref={strip} className="cl-nodes" aria-label="Clients" onKeyDown={onKey}>
          {CLIENTS.map((x, i) => (
            <li key={x.id}>
              <ClientNode name={x.name} {...logoOf(x)} display={x.logoDisplay} relationship={x.relationship} aria-pressed={i === sel} tabIndex={i === stop ? 0 : -1} data-i={i} data-on={i === sel || undefined} data-linked={related[i].length > 0 || undefined} onClick={() => pick(i)} onFocus={() => pick(i)} />
            </li>
          ))}
        </ul>
      </div>

      {sel >= 0 && (
      <div className="cl-story" aria-live="polite" key={CLIENTS[sel].id} data-plain={related[sel].length === 0 || undefined}>
        <div>
          <p className="eyebrow">Selected collaboration</p>
          <h3>{CLIENTS[sel].name}</h3>
          {CLIENTS[sel].relationship !== "unconfirmed" && CLIENTS[sel].attribution && <p className="muted">{CLIENTS[sel].attribution}</p>}
        </div>
        {related[sel].length > 0 ? (
          <ul>
            {related[sel].map((p) => (
              <li key={p!.slug}>
                <Link href={`/work/${p!.slug}`}>
                  <b>{p!.title}</b>
                  <span>{placeYear({ title: p!.title, location: p!.location, year: p!.year })}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="cl-none">
            <Link href="/work" className="btn btn-primary">Explore our work →</Link>
          </div>
        )}
      </div>
      )}
    </div>
  );
}
