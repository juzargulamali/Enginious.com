import type { Metadata } from "next";
import Link from "next/link";
import "./solutions.css";
import { Markdown } from "@/components/Markdown";
import { JsonLd } from "@/components/JsonLd";
import { Photo } from "@/components/Photo";
import { RegionProjects } from "@/components/RegionProjects";
import { getContent } from "@/lib/content/load";
import { faqsFor, projectsForSolution, technologiesForSolution } from "@/lib/content/related";
import { finderPublic } from "@/lib/finder-public";
import { breadcrumbLd, faqLd, servicesLd } from "@/lib/seo/jsonld";
import { buildMetadata } from "@/lib/seo/metadata";
import type { Solution } from "@/lib/content/types";

export async function generateMetadata(): Promise<Metadata> {
  return buildMetadata({ path: "/solutions", pageKey: "solutions", title: "Solutions", description: "What you can commission from Enginious: events, exhibitions and brand activations, experience centres and permanent installations." });
}

/**
 * The three commercial offerings always have a destination here, at a fixed anchor, whatever the CMS holds:
 *   #events · #experience-centres · #permanent-installations
 * Each is the published Solution whose "Offering" is set to that kind; before one exists, an older record with a known slug is used;
 * failing that, a short built-in introduction (the same approved wording as the homepage cards) with whatever published projects and
 * technologies are marked as that kind. One record is shown once: a combined record fills the first offering it matches and the other
 * offering falls back to its introduction. Every other Solution is listed below as a supporting service. Empty parts are not rendered.
 */
type Kind = "event" | "centre" | "permanent";
const OFFERINGS: { kind: Kind; anchor: string; title: string; summary: string; legacy: string[]; cta: string }[] = [
  { kind: "event", anchor: "events", title: "Events, exhibitions and brand activations", summary: "Technology and content for stands, roadshows and brand moments, built to draw a crowd and keep it.", legacy: ["events-exhibitions-and-activations"], cta: "Plan an event or activation" },
  { kind: "centre", anchor: "experience-centres", title: "Experience centres", summary: "Immersive, interactive spaces that explain a brand, product or place.", legacy: ["experience-centres", "experience-centres-and-permanent-installations"], cta: "Plan an experience centre" },
  { kind: "permanent", anchor: "permanent-installations", title: "Permanent installations", summary: "Experiential spaces tailored to your needs, with maintenance and support that keeps them running.", legacy: ["permanent-installations"], cta: "Plan a permanent installation" },
];
const blank = (o: (typeof OFFERINGS)[number]): Solution => ({ slug: o.anchor, title: o.title, summary: o.summary, benefits: [], process: [], technologies: [], projects: [], media: [], order: 0, featured: false, kind: o.kind, audience: [], applications: [] });

export default async function Solutions() {
  const c = await getContent();
  const used = new Set<string>();
  const offerings = OFFERINGS.map((o) => {
    const rec = c.solutions.find((s) => s.kind === o.kind && !used.has(s.slug)) ?? c.solutions.find((s) => !s.kind && o.legacy.includes(s.slug) && !used.has(s.slug));
    if (rec) used.add(rec.slug);
    return { o, s: rec ? { ...rec, kind: o.kind } : blank(o), fromCms: !!rec };
  });
  const supporting = c.solutions.filter((s) => !used.has(s.slug));
  const allFaqs = [...offerings.map((x) => x.s), ...supporting].flatMap((s) => faqsFor(c.faqs, "solutions", s.slug));
  const shownFaqs = allFaqs.filter((f, i) => allFaqs.findIndex((x) => x.slug === f.slug) === i);

  const parts = (s: Solution, cta: string, anchor: string) => {
    const techs = technologiesForSolution(s, c.technologies);
    const projects = projectsForSolution(s, c.projects, 3);
    const faqs = faqsFor(c.faqs, "solutions", s.slug);
    const media = s.media.filter((id) => c.images[id]).slice(0, 3);
    const answer = c.shortAnswers.solution[s.slug];
    return (
      <>
        <p className="lede sol-sum">{s.summary}</p>
        {answer && answer !== s.summary && <p className="sol-answer">{answer}</p>}
        {s.body && <div className="sol-body"><Markdown source={s.body} /></div>}
        {(s.benefits.length > 0 || s.audience.length > 0 || s.applications.length > 0) && (
          <div className="sol-cols">
            {s.benefits.length > 0 && <div data-solution-part="offer"><h3>What we offer</h3><ul>{s.benefits.map((b) => <li key={b}>{b}</li>)}</ul></div>}
            {s.audience.length > 0 && <div data-solution-part="audience"><h3>Who it is for</h3><ul>{s.audience.map((b) => <li key={b}>{b}</li>)}</ul></div>}
            {s.applications.length > 0 && <div data-solution-part="applications"><h3>Typical applications</h3><ul>{s.applications.map((b) => <li key={b}>{b}</li>)}</ul></div>}
          </div>
        )}
        {media.length > 0 && <div className="sol-media" data-solution-part="media">{media.map((id) => <span key={id}><Photo id={id} sizes="(max-width: 800px) 100vw, 380px" /></span>)}</div>}
        {techs.length > 0 && (
          <div data-solution-part="technologies">
            <h3>Relevant technologies</h3>
            <p className="sol-chips">{techs.map((t) => <Link key={t.slug} href={`/technologies/${t.slug}`} className="chip">{t.name}</Link>)}</p>
          </div>
        )}
        {s.process.length > 0 && (
          <div data-solution-part="process">
            <h3>How we deliver it</h3>
            <ol className="sol-steps">{s.process.map((p, i) => <li key={p.title}><i aria-hidden="true">{String(i + 1).padStart(2, "0")}</i><b>{p.title}</b>{p.body && <span>{p.body}</span>}</li>)}</ol>
          </div>
        )}
        {projects.length > 0 && (
          <div data-solution-part="projects">
            <h3>Relevant projects</h3>
            <RegionProjects projects={projects} all="/work" />
          </div>
        )}
        {faqs.length > 0 && (
          <div data-solution-part="faqs">
            <h3>Questions</h3>
            <div className="sol-faqs">{faqs.map((f) => <details key={f.slug}><summary>{f.question}</summary><div><Markdown source={f.answer} /></div></details>)}</div>
          </div>
        )}
        <p className="sol-cta"><Link href="/contact" className="btn btn-primary" data-solution-cta={anchor}>{s.ctaLabel ?? cta} →</Link></p>
      </>
    );
  };

  return (
    <>
      <JsonLd data={breadcrumbLd([{ name: "Home", path: "/" }, { name: "Solutions", path: "/solutions" }])} />
      <JsonLd data={servicesLd(c)} />
      <JsonLd data={faqLd(shownFaqs)} />
      <section className="container" style={{ paddingBlock: "clamp(32px, 6vw, 80px)" }}>
        <p className="eyebrow">Solutions</p>
        <h1 style={{ marginTop: 12, maxWidth: "calc(16 * var(--ch-h1))" }}>What you can commission.</h1>
        <p className="lede" style={{ marginTop: "1.25rem", maxWidth: "calc(62 * var(--ch-body))" }}>Enginious combines strategy, content, software, hardware and integration in one team.</p>
        <nav className="sol-nav" aria-label="Offerings">
          {offerings.map(({ o, s }) => <a key={o.anchor} href={`#${o.anchor}`} className="chip">{s.title}</a>)}
        </nav>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 22 }}>
          <Link href="/contact" className="btn btn-primary">Start a project →</Link>
          <Link href="/technologies" className="btn">Explore technologies</Link>
          {finderPublic(c).readiness.ready && <Link href="/experience-finder" className="btn" data-finder-entry="solutions">Find the right technology</Link>}
          {c.build.live && <Link href="/inside-the-build" className="btn" data-build-entry="solutions">Inside the build</Link>}
        </div>
      </section>
      <section className="container section" style={{ paddingTop: 0 }}>
        <div className="sol-list">
          {offerings.map(({ o, s, fromCms }, i) => (
            <article key={o.anchor} id={o.anchor} className="panel sol" data-solution={o.kind} data-solution-source={fromCms ? "cms" : "built-in"}>
              {/* Links to the record's own address (/solutions#its-slug) keep working. */}
              {fromCms && s.slug !== o.anchor && <span id={s.slug} className="sol-alias" aria-hidden="true" />}
              <p className="eyebrow">{String(i + 1).padStart(2, "0")} · Offering</p>
              <h2>{s.title}</h2>
              {parts(s, o.cta, o.anchor)}
            </article>
          ))}
        </div>
        {supporting.length > 0 && (
          <>
            <h2 className="sol-more-h">Supporting services</h2>
            <div className="sol-list">
              {supporting.map((s) => (
                <article key={s.slug} id={s.slug} className="panel sol" data-solution="service">
                  <h3 className="sol-title">{s.title}</h3>
                  {parts(s, "Talk to us about this", s.slug)}
                </article>
              ))}
            </div>
          </>
        )}
      </section>
    </>
  );
}
