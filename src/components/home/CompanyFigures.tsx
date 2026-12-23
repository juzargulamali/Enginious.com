import type { PublicFigures } from "@/lib/company-figures";
import { formatFigure } from "@/lib/company-figures";

/**
 * Approved company figures, plain text, rendered on the server in normal flow below the hero (E05-04).
 * No counters, no animation, no client code. The caller passes nothing when fewer than two figures are approved and visible, and then
 * nothing renders at all (no gap). One value is champagne (the first); the others are white; qualifiers are subdued.
 */
export function CompanyFigures({ figures }: { figures?: PublicFigures | null }) {
  if (!figures || figures.items.length < 2) return null;
  const n = figures.items.length;
  return (
    <section className="cf" aria-labelledby={figures.heading ? "cf-h" : undefined} aria-label={figures.heading ? undefined : "Company figures"} data-company-figures data-n={n}>
      <div className="container">
        {figures.heading && <h2 id="cf-h" className="cf-h eyebrow">{figures.heading}</h2>}
        <dl className="cf-list">
          {figures.items.map((f, i) => (
            <div key={f.label} className="cf-item" data-focal={i === 0 ? "" : undefined}>
              <dd className="cf-v">{formatFigure(f)}</dd>
              <dt className="cf-l">{f.label}</dt>
              {f.unit && <dd className="cf-u">{f.unit}</dd>}
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
