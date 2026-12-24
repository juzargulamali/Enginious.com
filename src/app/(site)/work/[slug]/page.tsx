import { TrackView } from "@/components/Track";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ExperienceTabs } from "@/components/ExperienceTabs";
import { JsonLd } from "@/components/JsonLd";
import { Markdown } from "@/components/Markdown";
import { Photo } from "@/components/Photo";
import { WorkGallery } from "@/components/gallery/WorkGallery";
import { galleryData } from "@/lib/gallery-data";
import "@/components/work.css";
import { PROJECT_TYPE_OPTS } from "@/lib/cms/schema";
import { similarProjects, technologiesForProject, testimonialForProject } from "@/lib/content/related";
import { coverFor } from "@/lib/listing";
import { parseVideoUrl } from "@/lib/video";
import { getContent } from "@/lib/content/load";
import { breadcrumbLd, projectLd } from "@/lib/seo/jsonld";
import { buildMetadata } from "@/lib/seo/metadata";

export async function generateStaticParams() {
  return (await getContent()).projects.map((p) => ({ slug: p.slug })); // every published project has a page; new CMS items render on demand
}

export async function generateMetadata({ params }: PageProps<"/work/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const p = (await getContent()).projects.find((x) => x.slug === slug);
  if (!p) return { title: "Not found", robots: { index: false } };
  return buildMetadata({ path: `/work/${p.slug}`, title: p.caseStudy ? `${p.title}: case study` : p.title, description: p.summary, seo: p.seo, image: [p.cover, ...(p.media ?? [])] });
}

const CHAPTERS = [["overview", "Overview"], ["gallery", "Gallery"], ["challenge", "Challenge"], ["concept", "Concept"], ["solution", "Solution"], ["experience", "Experience"], ["technologies", "Technologies"], ["scope", "Scope"], ["execution", "Execution"], ["results", "Results"]] as const;
type ChapterId = (typeof CHAPTERS)[number][0];
const STACK = (v: string) => ({ ["--stack" as string]: v });

/**
 * One layout for every project. A section is drawn only when it has content, so a project with just a summary is a short, complete page
 * (title, facts, overview, related work, enquiry) and a flagship case study tells the whole story. Nothing here invents content:
 * no placeholder panels, and only images present in the public registry (`c.images`) are ever passed on.
 */
export default async function CaseStudy({ params }: PageProps<"/work/[slug]">) {
  const { slug } = await params;
  const c = await getContent();
  const p = c.projects.find((x) => x.slug === slug);
  if (!p) notFound(); // unpublished and archived items are not in the content at all
  const pub = (id: string | undefined): id is string => !!id && !!c.images[id];
  const techs = technologiesForProject(p, c.technologies);
  // The Experience gallery: one deterministic adapter over the film, cover, photographs and more videos (lib/gallery.ts). Only public pictures resolve.
  const gal = galleryData(p, c.images);
  // The opening picture behind the title (unchanged): the chosen cover, else the first gallery photograph.
  const openImage = pub(p.cover) ? p.cover : gal.items.find((i) => i.kind === "photo")?.image;
  const outcomes = (p.outcomes ?? []).filter((o) => o.label && o.value);
  const scope = (p.scope ?? []).map((x) => x.trim()).filter(Boolean);
  const related = similarProjects(p, c.projects, 3).map((r) => { const cover = coverFor({ poster: r.item.cover, media: r.item.media }, (id) => !!c.images[id]); return { ...r.item, image: cover.kind === "image" ? cover.id : undefined }; });
  const relatedHasImage = related.some((r) => r.image);
  const quote = testimonialForProject(c.testimonials, p.slug);
  const typeLabel = PROJECT_TYPE_OPTS.find((o) => o.value === p.projectType)?.label;
  const isInstallation = p.projectType === "centre" || p.projectType === "permanent";
  const hasExperience = !!p.experience || p.slug === "whx";
  const has: Record<ChapterId, boolean> = {
    overview: true, gallery: gal.items.length > 0, challenge: !!p.challenge, concept: !!p.concept, solution: !!p.solution, experience: hasExperience, technologies: techs.length > 0,
    scope: scope.length > 0, execution: !!p.execution, results: !!p.results || outcomes.length > 0,
  };
  const chapters = CHAPTERS.filter(([id]) => has[id]);
  const withNav = chapters.length > 3; // a short page needs no chapter list

  const sections = (
    <div className="stack pj-sections" style={{ minWidth: 0 }}>
      {p.challenge && (
        <section id="challenge" className="stack" style={STACK("0.8rem")} data-project-section="challenge">
          <h2>The challenge</h2>
          <div className="lede"><Markdown source={p.challenge} /></div>
        </section>
      )}

      {p.concept && (
        <section id="concept" className="stack" style={STACK("0.8rem")} data-project-section="concept">
          <h2>The creative concept</h2>
          <div className="muted"><Markdown source={p.concept} /></div>
        </section>
      )}

      {p.solution && (
        <section id="solution" className="stack" style={STACK("0.8rem")} data-project-section="solution">
          <h2>The engineering solution</h2>
          <div className="muted"><Markdown source={p.solution} /></div>
        </section>
      )}

      {hasExperience && (
        <section id="experience" className="stack" style={STACK("1rem")} data-project-section="experience">
          <h2>The visitor experience</h2>
          {p.experience && <div className="muted"><Markdown source={p.experience} /></div>}
          {p.slug === "whx" && (
            <>
              <p className="muted">Two experiences were delivered:</p>
              <ExperienceTabs />
              <p className="muted">The activation showed how kinetic and motion-driven displays can elevate healthcare communication, turning static content into a more engaging and memorable experience.</p>
            </>
          )}
        </section>
      )}

      {techs.length > 0 && (
        <section id="technologies" className="stack" style={STACK("0.8rem")} data-project-section="technologies">
          <h2>Technologies used</h2>
          <ul style={{ display: "flex", gap: 8, flexWrap: "wrap", listStyle: "none", padding: 0 }}>
            {techs.map((t) => <li key={t.slug}><Link href={`/technologies/${t.slug}`} className="chip">{t.name}</Link></li>)}
          </ul>
        </section>
      )}

      {scope.length > 0 && (
        <section id="scope" className="stack" style={STACK("1rem")} data-project-section="scope">
          <h2>Enginious scope of delivery</h2>
          <ul className="pj-list">{scope.map((x, i) => <li key={i}>{x}</li>)}</ul>
        </section>
      )}

      {p.execution && (
        <section id="execution" className="stack" style={STACK("0.8rem")} data-project-section="execution">
          <h2>Installation and execution</h2>
          <div className="muted"><Markdown source={p.execution} /></div>
        </section>
      )}

      {(p.results || outcomes.length > 0) && (
        <section id="results" className="stack" style={STACK("1rem")} data-project-section="results">
          <h2>Results and impact</h2>
          {p.results && <div className="muted"><Markdown source={p.results} /></div>}
          {outcomes.length > 0 && (
            <dl className="pj-figures" aria-label="Confirmed results">
              {outcomes.map((o) => <div key={o.label}><dt>{o.label}</dt><dd>{o.value}{o.source ? <small>Source: {o.source}</small> : null}</dd></div>)}
            </dl>
          )}
        </section>
      )}


      {related.length > 0 && (
        <section className="stack" style={STACK("1rem")} aria-labelledby="pj-related" data-project-section="related">
          <h2 id="pj-related">Related projects</h2>
          <ul className="tech-grid" style={{ ["--min" as string]: "220px" }}>
            {related.map((m) => (
              <li key={m.slug} className="panel tech-item" style={{ padding: 14 }}>
                {relatedHasImage && <div className="pj-rel-media">{m.image && <Photo id={m.image} sizes="(max-width: 860px) 100vw, 320px" label={false} />}</div>}
                <p className="eyebrow">{[m.location, m.year > 0 ? m.year : ""].filter(Boolean).join(" · ")}</p>
                <h3 style={{ marginTop: 6, fontSize: "1.1rem" }}><Link href={`/work/${m.slug}`}>{m.title}</Link></h3>
                {m.sector && <p className="muted" style={{ marginTop: 6, fontSize: "0.85rem" }}>{m.sector}</p>}
                <p style={{ marginTop: "auto", paddingTop: 12 }}><Link href={`/work/${m.slug}`} className="accent" aria-label={`${m.caseStudy ? "Read case study" : "View project"}: ${m.title}`}>{m.caseStudy ? "Read case study →" : "View project →"}</Link></p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {quote && (
        <section aria-label="Client testimonial" data-project-section="testimonial">
          <figure className="panel pj-quote">
            <blockquote><p>“{quote.quote}”</p></blockquote>
            <figcaption>
              {pub(quote.photo) && <span className="who"><Photo id={quote.photo} sizes="52px" label={false} /></span>}
              <span><strong style={{ color: "#fff" }}>{quote.name}</strong>{(quote.role || quote.organisation) && <><br />{[quote.role, quote.organisation].filter(Boolean).join(", ")}</>}</span>
              {pub(quote.logo) && <span className="logo"><Photo id={quote.logo} sizes="96px" label={false} position="css" /></span>}
            </figcaption>
          </figure>
        </section>
      )}

      <section className="panel pj-cta" aria-labelledby="pj-cta" data-project-section="cta">
        <h2 id="pj-cta" style={{ fontSize: "1.6rem" }}>Start a similar project</h2>
        <p className="muted" style={{ margin: "10px 0 18px", maxWidth: "calc(60 * var(--ch-body))" }}>Tell us about your event or space. We’ll include this example. You can change the selection.</p>
        <Link href={`/contact?project=${p.slug}${p.id ? `&pid=${p.id}` : ""}`} className="btn btn-primary" data-project-cta>Start a similar project →</Link>
      </section>
    </div>
  );

  return (
    <article className="container section" style={{ paddingTop: "clamp(24px, 4vw, 56px)" }}>
      <JsonLd data={breadcrumbLd([{ name: "Home", path: "/" }, { name: "Work", path: "/work" }, { name: p.title, path: `/work/${p.slug}` }])} />
      <JsonLd data={projectLd(c, p)} />
      <TrackView name="project_view" props={{ project: p.slug }} />
      <nav aria-label="Breadcrumb" className="muted" style={{ fontSize: "0.85rem" }}>
        <Link href="/work">Work</Link> / <span aria-current="page" style={{ color: "#fff" }}>{p.title}</span>
      </nav>

      <header id="overview" className="pj-open" data-project-open={openImage ? "image" : "plain"}>
        {openImage && <div className="pj-open-bg" data-media="pending"><Photo id={openImage} priority sizes="100vw" /></div>}
        <div className="pj-open-text">
          <p className="eyebrow">{p.caseStudy ? "Case study" : "Project"}</p>
          <h1 className="pj-title">{p.title}</h1>
          <p className="lede">{p.summary}</p>
        </div>
      </header>
      <div>
        <dl className="facts pj-facts">
          {p.client && <div><dt>Client</dt><dd>{p.client}</dd></div>}
          {p.clientAttribution && <div><dt>Delivered</dt><dd>{p.clientAttribution}</dd></div>}
          {p.partnerAttribution && <div data-project-partner><dt>Partner</dt><dd>{p.partnerAttribution}</dd></div>}
          {p.event && <div><dt>{isInstallation ? "Installation" : "Event"}</dt><dd>{p.event}</dd></div>}
          {p.location && <div><dt>Location</dt><dd>{p.location}</dd></div>}
          {p.year > 0 && <div><dt>Year</dt><dd>{p.year}</dd></div>}
          {p.sector && <div><dt>Industry</dt><dd>{p.sector}</dd></div>}
          {typeLabel && <div><dt>Project type</dt><dd>{typeLabel}</dd></div>}
        </dl>
      </div>

      {gal.items.length > 0 && (
        <section id="gallery" className="pj-media" data-project-section="gallery" aria-label="Project gallery"><WorkGallery data={gal} title={p.title} /></section>
      )}

      {withNav ? (
        <div className="case-grid">
          <nav aria-label="Chapters" className="chapters">
            {chapters.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
          </nav>
          {sections}
        </div>
      ) : <div style={{ marginTop: 48 }}>{sections}</div>}
    </article>
  );
}
