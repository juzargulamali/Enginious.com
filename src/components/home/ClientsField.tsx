"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Photo } from "@/components/Photo";
import { useContent } from "@/components/ContentProvider";
import type { Client } from "@/content/clients";

/**
 * "Connected through experience": a field of client nodes joined by restrained neon paths. Selecting a node brings it into
 * focus and reveals its published related work, location and a project link. A client without published linked work is a plain,
 * non-interactive name, and the story panel is absent when no client has any. Logos are shown only when an approved logo
 * file is registered (natural proportions, never cropped or approximated); until then the node is the client's name in plain type.
 * Direct clients and agency partners are distinguished only for entries whose relationship is confirmed.
 * Phones: a swipeable strip with the story underneath.
 */
export function ClientsField() {
  const { clients: ALL, projectBySlug, imageById } = useContent();
  // Clients the admin marked as featured come first; the CMS order is kept within each group.
  const CLIENTS = [...ALL.filter((c) => c.featured), ...ALL.filter((c) => !c.featured)];
  // The legend only names relationship kinds that are confirmed AND present, so nothing is implied about anyone else.
  const has = (...r: Client["relationship"][]) => CLIENTS.some((c) => r.includes(c.relationship));
  // Only clients with at least one published, linked project can be selected. The others are shown as plain names: no button, no empty panel.
  const linked = CLIENTS.map((c, i) => ({ i, related: c.projects.map(projectBySlug).filter((p) => !!p) })).filter((x) => x.related.length > 0);
  const [picked, setSel] = useState<number | null>(null);
  const strip = useRef<HTMLUListElement>(null);
  if (CLIENTS.length === 0) return null;
  const preferred = linked.find((x) => CLIENTS[x.i].id === "etihad") ?? linked[0];
  const current = linked.find((x) => x.i === picked) ?? preferred; // starts on a client that has work to show
  const sel = current?.i ?? -1;
  const pick = (i: number) => setSel(i);
  const step = (d: number) => {
    if (!linked.length) return;
    const next = linked[(linked.findIndex((x) => x.i === sel) + d + linked.length) % linked.length].i;
    setSel(next);
    strip.current?.querySelector<HTMLElement>(`[data-i="${next}"]`)?.focus();
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); step(1); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); step(-1); }
  };
  const node = (x: Client) => { const logo = (x.logoDark ? imageById(x.logoDark) : undefined) ?? (x.logo ? imageById(x.logo) : undefined); return logo ? <span className="logo"><Photo id={logo.id} sizes="140px" label={false} style={{ objectFit: "contain" }} /><span className="sr-only">{x.name}</span></span> : <span className="nm">{x.name}</span>; };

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
              {linked.some((l) => l.i === i) ? (
                <button type="button" aria-pressed={i === sel} tabIndex={i === sel ? 0 : -1} data-i={i} className="cl-node" data-on={i === sel || undefined} data-rel={x.relationship} onClick={() => pick(i)} onFocus={() => pick(i)}>
                  {node(x)}
                </button>
              ) : (
                <span className="cl-node" data-static data-rel={x.relationship}>{node(x)}</span>
              )}
            </li>
          ))}
        </ul>
      </div>

      {current && (
      <div className="cl-story" aria-live="polite" key={CLIENTS[sel].id}>
        <p className="eyebrow">Selected client</p>
        <h3>{CLIENTS[sel].name}</h3>
        {CLIENTS[sel].relationship !== "unconfirmed" && CLIENTS[sel].attribution && <p className="muted">{CLIENTS[sel].attribution}</p>}
        <ul>
          {current.related.map((p) => (
            <li key={p!.slug}>
              <Link href={`/work/${p!.slug}`}>
                <b>{p!.title}</b>
                <span>{p!.location} · {p!.year}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
      )}
    </div>
  );
}
