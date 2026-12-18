"use client";

import { useState } from "react";
import "./client-logo.css";
import { logoVars, resolveLogo, type LogoAssetLike, type LogoDisplay, type ResolvedLogo, type Variant } from "@/lib/client-logo";

/** What the node needs to know about the picture: the public site and the CMS preview both build this from their own media record. */
export interface LogoAsset extends LogoAssetLike { widths: number[]; alt: string; /** A complete picture address (demonstration shapes in the CMS preview); the public site never sets this. */ url?: string }

/**
 * One client node of the showcase: a rounded container that is the same height for every client, holding either the client's logo, fitted
 * and placed by the settings in lib/client-logo.ts, or just the name. THE PUBLIC SITE AND THE CMS PREVIEW BOTH RENDER THIS COMPONENT with
 * the same stylesheet, so the preview cannot differ from the website. It never crops visible artwork (the artwork box is sized to the
 * measured visible area and kept inside the safe area), never distorts it, and never recolours it. A picture that fails to load falls
 * back to the name as text.
 */
export function ClientNode({ tag = "button", name, asset, display, variant = "logo", state, relationship, children, ...rest }: {
  tag?: "button" | "span"; name: string; asset?: LogoAsset; display?: LogoDisplay; variant?: Variant; state?: "normal" | "hover" | "selected";
  relationship?: string; children?: React.ReactNode;
} & Omit<React.HTMLAttributes<HTMLElement>, "children"> & { "data-on"?: boolean | undefined; "data-i"?: number; "data-linked"?: boolean | undefined; "aria-pressed"?: boolean; type?: "button"; tabIndex?: number }) {
  // The address of the picture that failed to load (so a different picture is tried afresh, with no reset needed).
  const [failedKey, setFailedKey] = useState("");
  const key = asset ? (asset.url ?? asset.src) : "";
  const show = !!asset && failedKey !== key;
  const r: ResolvedLogo | undefined = show ? resolveLogo(display, variant, asset) : undefined;
  const { className, style, ...more } = rest as { className?: string; style?: React.CSSProperties };
  const common = { ...more, className: ["cl-node", className].filter(Boolean).join(" "), "data-rel": relationship, "data-state": state && state !== "normal" ? state : undefined };
  const Tag = tag as "button";
  if (!r || !asset) return <Tag {...(common as object)} {...(tag === "button" ? { type: "button" as const } : {})} style={style}><span className="nm">{name}</span>{children}</Tag>;
  const bw = r.crop.x1 - r.crop.x0;
  const set = asset.widths.map((w) => `${asset.src}-${w}.webp ${w}w`).join(", ");
  const largest = asset.widths[asset.widths.length - 1];
  return (
    <Tag {...(common as object)} {...(tag === "button" ? { type: "button" as const } : {})} data-logo="" data-fmt={r.shape} data-bg={r.settings.bg} data-h={r.settings.h} data-v={r.settings.v} data-art-mode={r.trimmed ? "trimmed" : "whole"}
      style={{ ...(logoVars(r) as React.CSSProperties), ...style }}>
      <span className="cl-back" aria-hidden="true" />
      <span className="cl-box">
        <span className="cl-art" data-logo-art="">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img ref={(el) => { if (el && el.complete && el.naturalWidth === 0 && el.currentSrc) setFailedKey(key); }} src={asset.url ?? `${asset.src}-${largest}.webp`} srcSet={asset.url ? undefined : set} sizes={`${Math.min(1600, Math.ceil(240 / bw))}px`} width={asset.width} height={asset.height} alt={asset.alt} loading="lazy" decoding="async" onError={() => setFailedKey(key)} />
        </span>
      </span>
      <span className="sr-only">{name}</span>
      {children}
    </Tag>
  );
}
