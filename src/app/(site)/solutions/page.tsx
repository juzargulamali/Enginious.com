import { HeroArt } from "@/components/HeroArt";
import { assignOfferings } from "@/lib/offerings";
import type { Metadata } from "next";
import Link from "next/link";
import "./solutions.css";
import { Markdown } from "@/components/Markdown";
import { JsonLd } from "@/components/JsonLd";
import { Photo } from "@/components/Photo";
import { TechForm } from "@/components/TechForm";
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
const OFFERINGS: { kind: Kind; anchor: string; short: string; x: number; y: number; title: string; summary: string; legacy: string[]; cta: string }[] = [
  { kind: "event", anchor: "events", short: "Events & exhibitions", x: 24, y: 38, title: "Events, exhibitions and brand activations", summary: "Technology and content for stands, roadshows and brand moments, built to draw a crowd and keep it.", legacy: ["events-exhibitions-and-activations"], cta: "Plan an event or activation" },
  { kind: "centre", anchor: "experience-centres", short: "Experience centres", x: 57, y: 23, title: "Experience centres", summary: "Plan a complete visitor journey through a showroom, museum or centre, from the first exhibit to the controls your staff use each day.", legacy: ["experience-centres", "experience-centres-and-permanent-installations"], cta: "Plan an experience centre" },
  { kind: "permanent", anchor: "permanent-installations", short: "Permanent installations", x: 86, y: 19, title: "Permanent installations", summary: "Add a kinetic feature, interactive wall or exhibit to your venue, with installation and a support plan suited to the space.", legacy: ["permanent-installations"], cta: "Plan a permanent installation" },
];
/** The offer a Solutions button carries to the Contact form. Only these three values exist; Contact checks them against its own allowlist. */
const OFFER_PARAM: Record<string, Kind> = { events: "event", "experience-centres": "centre", "permanent-installations": "permanent" };
const blank = (o: (typeof OFFERINGS)[number]): Solution => ({ slug: o.anchor, title: o.title, summary: o.summary, benefits: [], process: [], technologies: [], projects: [], media: [], order: 0, featured: false, kind: o.kind, audience: [], applications: [] });

export default async function Solutions() {
  const c = await getContent();
  const assigned = assignOfferings(c.solutions);
  const offerings = OFFERINGS.map((o, i) => {
    const rec = assigned.slots[i].record;
    return { o, s: rec ? { ...rec, kind: o.kind } : blank(o), fromCms: !!rec };
  });
  const supporting = assigned.supporting;
  const allFaqs = [...offerings.map((x) => x.s), ...supporting].flatMap((s) => faqsFor(c.faqs, "solutions", s.slug));
  const shownFaqs = allFaqs.filter((f, i) => allFaqs.findIndex((x) => x.slug === f.slug) === i);

  // The same delivery method printed under two offers is shown once; the later offers link to the Company page that explains it.
  const seenProcess = new Set<string>();
  const parts = (s: Solution, cta: string, anchor: string, lead = false) => {
    const techs = technologiesForSolution(s, c.technologies);
    const projects = projectsForSolution(s, c.projects, 3);
    const faqs = faqsFor(c.faqs, "solutions", s.slug);
    const media = s.media.filter((id) => c.images[id]).slice(0, 3).slice(lead ? 1 : 0); // an offering's first photograph is the large image beside its text
    const answer = c.shortAnswers.solution[s.slug];
    const mine = s.process.length ? JSON.stringify(s.process) : "";
    const repeat = !!mine && seenProcess.has(mine);
    if (mine) seenProcess.add(mine);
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
        {repeat && (
          <p data-solution-part="process-link" className="muted">We deliver every offer through the same process. <Link href="/company#process" className="accent">See how a project runs →</Link></p>
        )}
        {s.process.length > 0 && !repeat && (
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
        <p className="sol-cta"><Link href={OFFER_PARAM[anchor] ? `/contact?offer=${OFFER_PARAM[anchor]}` : "/contact"} className="btn btn-primary" data-solution-cta={anchor}>{s.ctaLabel ?? cta} →</Link></p>
      </>
    );
  };

  return (
    <>
      <JsonLd data={breadcrumbLd([{ name: "Home", path: "/" }, { name: "Solutions", path: "/solutions" }])} />
      <JsonLd data={servicesLd(c)} />
      <JsonLd data={faqLd(shownFaqs)} />
      <div className="sx-page">
      <section className="sx-hero" aria-labelledby="sol-h">
        <div className="container sx-hero-grid">
          <div className="sx-copy">
            <p className="eyebrow">Solutions</p>
            <h1 id="sol-h">What you can <span className="accent">commission.</span></h1>
            <p className="lede">Enginious combines strategy, content, software, hardware and integration in one team.</p>
            <div className="sx-cta">
              <Link href="/contact" className="btn btn-primary">Start a project →</Link>
              <Link href="/technologies" className="btn">Explore technologies</Link>
              {finderPublic(c).readiness.ready && <Link href="/experience-finder" className="btn" data-finder-entry="solutions">Find the right technology</Link>}
              {c.build.live && <Link href="/inside-the-build" className="btn" data-build-entry="solutions">Inside the build</Link>}
            </div>
          </div>
          <figure className="sx-fig" data-hero-art="solutions">
            <div className="sx-stage">
              <HeroArt name="solutions" avif={[640, 800, 1080, 1902]} webp={[640, 1080, 1902]} w={1902} h={827} sizes="(max-width: 900px) calc(100vw - 2 * clamp(16px, 4vw, 40px)), 62vw" alt="Concept render of one connected exhibition miniature: an event pavilion with interactive tables on the left, a curved panoramic experience centre in the middle and a permanent installation with bronze fins on the right." />
              <ul className="sx-marks" aria-label="Offerings in the picture">
                {offerings.map(({ o }, i) => (
                  <li key={o.anchor}>
                    <a className="sx-mk" href={`#${o.anchor}`} data-k={o.anchor} data-hero-marker={o.anchor} aria-label={`${String(i + 1).padStart(2, "0")}, ${o.short}`} style={{ ["--x" as string]: `${o.x}%`, ["--y" as string]: `${o.y}%` }}>
                      <span className="n" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
                      <span className="stem" aria-hidden="true" />
                      <span className="dot" aria-hidden="true" />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </figure>
        </div>
        <div className="container">
          <nav className="sol-nav sx-strip" aria-label="Offerings">
            {offerings.map(({ o }, i) => (
              <a key={o.anchor} href={`#${o.anchor}`} data-k={o.anchor} data-strip={o.anchor}>
                <i aria-hidden="true">{String(i + 1).padStart(2, "0")}</i>
                <span>{o.short}</span>
                <b aria-hidden="true">→</b>
              </a>
            ))}
          </nav>
        </div>
      </section>
      <section className="container section sx-body" style={{ paddingTop: 0 }}>
        <div className="sol-list">
          {offerings.map(({ o, s, fromCms }, i) => {
            const lead = s.media.find((id) => c.images[id]);
            return (
              <article key={o.anchor} id={o.anchor} className="sol sx-ed" data-solution={o.kind} data-solution-source={fromCms ? "cms" : "built-in"} data-flip={i % 2 === 1 || undefined} data-photo={lead ? "" : undefined}>
                {/* Links to the record's own address (/solutions#its-slug) keep working. */}
                {fromCms && s.slug !== o.anchor && <span id={s.slug} className="sol-alias" aria-hidden="true" />}
                {lead && <div className="sx-photo" data-solution-part="lead-photo"><Photo id={lead} sizes="(max-width: 900px) 100vw, 56vw" /></div>}
                <div className="sx-text">
                  <p className="eyebrow">{String(i + 1).padStart(2, "0")} · Offering</p>
                  <h2>{s.title}</h2>
                  {parts(s, o.cta, o.anchor, !!lead)}
                </div>
              </article>
            );
          })}
        </div>
        {supporting.length > 0 && (
          <>
            <h2 className="sol-more-h">Supporting services</h2>
            <div className="sx-svcs">
              {supporting.map((s, i) => {
                const tech = technologiesForSolution(s, c.technologies)[0];
                return (
                  <article key={s.slug} id={s.slug} className="sol sx-svc" data-solution="service">
                    <div className="sx-svc-h">
                      <span className="sx-svc-n" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
                      {tech && <span className="sx-svc-art" aria-hidden="true"><TechForm slug={tech.slug} size={56} /></span>}
                      <h3 className="sol-title">{s.title}</h3>
                    </div>
                    <div className="sx-svc-b">{parts(s, "Talk to us about this", s.slug)}</div>
                  </article>
                );
              })}
            </div>
          </>
        )}
      </section>
      </div>
    </>
  );
}
