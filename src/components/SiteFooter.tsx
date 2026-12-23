import { ConsentSettings } from "./ConsentGate";
import Link from "next/link";
import { Logo } from "./Logo";
import { finderPublic } from "@/lib/finder-public";
import { COMPANY_PROFILE_PATH } from "@/lib/media";
import type { SiteContent } from "@/lib/content/types";

export function SiteFooter({ content }: { content: SiteContent }) {
  const { settings, regions } = content;
  const finderOn = finderPublic(content).readiness.ready;
  const social = Object.entries(settings.social).filter(([, v]) => !!v) as [string, string][];
  const SOCIAL_LABEL: Record<string, string> = { linkedin: "LinkedIn", instagram: "Instagram", x: "X", youtube: "YouTube" };
  return (
    <footer className="site-footer">
      <div className="container footer-grid">
        <div className="stack" style={{ ["--stack" as string]: "0.9rem" }}>
          <Logo />
          <p style={{ maxWidth: "calc(34 * var(--ch-body))" }}>{settings.footerText ?? "Driven by innovation. Experiential technology, engineered in Dubai and delivered worldwide."}</p>
          <p>
            <a href={`mailto:${settings.contactEmail}`}>{settings.contactEmail}</a>
            <br />
            <a href={`tel:${settings.contactPhone.replace(/\s/g, "")}`}>{settings.contactPhone}</a>
          </p>
          {social.length > 0 && (
            <p style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
              {social.map(([k, v]) => <a key={k} href={v} target="_blank" rel="noopener noreferrer">{SOCIAL_LABEL[k] ?? k}</a>)}
            </p>
          )}
        </div>
        <div>
          <h2>Explore</h2>
          <Link href="/work">Work</Link>
          <Link href="/technologies">Technologies</Link>
          <Link href="/solutions">Solutions</Link>
          {content.articles.length > 0 && <Link href="/insights">Insights</Link>}
          {content.build.live && <Link href="/inside-the-build" data-build-entry="footer">Inside the build</Link>}
          {finderOn && <Link href="/experience-finder" data-finder-entry="footer">Experience Finder</Link>}
        </div>
        <div>
          <h2>Company</h2>
          <Link href="/company">Our story</Link>
          <Link href="/company/team">Team &amp; leadership</Link>
          <Link href="/careers">Careers</Link>
          <Link href="/contact">Start a project</Link>
          <Link href="/project-brief">Project brief</Link>
          {settings.companyProfileUrl && <a href={COMPANY_PROFILE_PATH} target="_blank" rel="noopener">Company profile (PDF)</a>}
        </div>
        <div>
          <h2>Regions</h2>
          {Object.values(regions).map((r) => (
            <Link key={r.key} href={r.href}>
              {r.name} · {r.role}
            </Link>
          ))}
          <Link href="/privacy">Privacy notice</Link>
          <ConsentSettings />
        </div>
      </div>
      <div className="container" style={{ marginTop: 32 }}>
        <p>© {new Date().getFullYear()} {settings.companyName}. All rights reserved.</p>
      </div>
    </footer>
  );
}
