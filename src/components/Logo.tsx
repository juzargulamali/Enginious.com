import Link from "next/link";

/**
 * The official Enginious logo (Brand Kit 03.1), shown as supplied: never stretched, cropped, recoloured or redrawn, and never
 * rebuilt from text. The name in the logo is set in Besan, a licensed display face that is not used anywhere on the website. The logo is
 * served as SVG converted mechanically from the supplied EPS files, where every letter (name and tagline) is already outlined: only paths
 * and fills, no live text, font, script or external reference (scripts/brand/eps-to-svg.py; the supplied SVGs, which need Besan installed,
 * are not deployed).
 *
 *  - horizontal SVG (391.213 x 63.018, the exact artwork box), shown 30 px high = 186 px wide (kit minimum 180): the main logo, "dark" for the site's dark surfaces, "light" for white or mist surfaces
 *  - mark: the circuit symbol alone (the four symbol paths of the same EPS, nothing else), shown where the bar is too narrow for the
 *    horizontal logo (see "COMPACT HEADER" in globals.css). Kit minimum widths on screen: horizontal 180 px, symbol 32 px.
 * Clear space: half the symbol's height on every side (.logo-link in globals.css).
 */
const H = { width: 391.213, height: 63.018 } as const;

export function Logo({ className = "", surface = "dark", compact = true }: { className?: string; surface?: "dark" | "light"; compact?: boolean }) {
  const horizontal = `/brand/enginious-horizontal-${surface}.svg`;
  const mark = surface === "light" ? "/brand/enginious-mark-light.svg" : "/brand/enginious-mark.svg";
  return (
    <Link href="/" className={`logo-link ${className}`} aria-label="Enginious home" data-surface-logo={surface}>
      {/* The brand files are static, already optimised artwork with fixed proportions: a plain <img> keeps them exactly as supplied. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="logo-h" src={horizontal} alt="" width={H.width} height={H.height} decoding="async" />
      {compact && (
        // lazy + display:none in the roomy layouts means the symbol is only downloaded when it is actually shown
        // eslint-disable-next-line @next/next/no-img-element
        <img className="logo-s" src={mark} alt="" width={88.721} height={63.018} loading="lazy" decoding="async" />
      )}
    </Link>
  );
}
