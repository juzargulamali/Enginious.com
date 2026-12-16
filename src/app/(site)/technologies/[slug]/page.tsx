import { VideoPlayer } from "@/components/video/VideoPlayer";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AddToBrief } from "@/components/AddToBrief";
import { JsonLd } from "@/components/JsonLd";
import { Markdown } from "@/components/Markdown";
import { Photo } from "@/components/Photo";
import { TechForm } from "@/components/TechForm";
import "@/components/techart.css";
import "@/components/techdetail.css";
import { TriHelixDemo } from "@/components/TriHelixDemo";
import { getContent } from "@/lib/content/load";
import { MARKET_OPTS, PROJECT_TYPE_OPTS } from "@/lib/cms/schema";
import { faqsFor, projectsForTechnology, relatedTechnologies, sameApplicationTechnologies } from "@/lib/content/related";
import { breadcrumbLd, faqLd, technologyVideoLd } from "@/lib/seo/jsonld";
import { buildMetadata } from "@/lib/seo/metadata";

export async function generateStaticParams() {
  return (await getContent()).technologies.map((t) => ({ slug: t.slug })); // every published technology has a page; new CMS items render on demand
}

export async function generateMetadata({ params }: PageProps<"/technologies/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const c = await getContent();
  const t = c.technologies.find((x) => x.slug === slug);
  if (!t) return { title: "Not found", robots: { index: false } };
  // Description: the page's own search description, else the editor's short answer ("what it is"), else the card summary.
  return buildMetadata({ path: `/technologies/${t.slug}`, title: t.name, description: c.shortAnswers.technology[t.slug] ?? t.summary, seo: t.seo, image: [t.cover, ...(t.media ?? [])] });
}

export default async function TechnologyPage({ params }: PageProps<"/technologies/[slug]">) {
  const { slug } = await params;
  const c = await getContent();
  const t = c.technologies.find((x) => x.slug === slug);
  if (!t) notFound();
  const cat = c.techCategories.find((x) => x.key === t.category) ?? { key: "", label: "Technology", blurb: "" }; // an unknown category is not shown as another one
  // The first paragraph of the description is the introduction; the rest is the body ("What it does").
  const [intro, ...restParts] = (t.description ?? "").split(/\n\s*\n/);
  const body = restParts.join("\n\n").trim();
  const media = (t.media ?? []).filter((id) => c.images[id]);
  const shortAnswer = c.shortAnswers.technology[t.slug];

  // Every section below is shown only when it has content: nothing is estimated, and an empty field leaves no heading behind.
  const text = (v: string | undefined) => (v ?? "").trim();
  const interaction = text(t.interaction), howItWorks = text(t.howItWorks), customisation = text(t.customisation), requirements = text(t.requirements), availabilityNote = text(t.availabilityNote);
  const useCases = (t.useCases ?? []).filter((u) => u.trim());
  const suitable = PROJECT_TYPE_OPTS.filter((o) => (t.eventTypes ?? []).includes(o.value));
  const markets = MARKET_OPTS.filter((o) => (t.markets ?? []).includes(o.value));
  const specs = (t.specs ?? []).filter((s) => s.label?.trim() && s.value?.trim());
  const tags = c.techTags.filter((d) => (t.tags ?? []).includes(d.key));
  const projects = projectsForTechnology(t, c.projects);
  const related = relatedTechnologies(t, c.technologies, 4).map((x) => x.item);
  const sameApplication = sameApplicationTechnologies(t, c.technologies, related.map((x) => x.slug));
  const faqs = faqsFor(c.faqs, "technologies", t.slug);
  const catLabel = (key: string) => c.techCategories.find((x) => x.key === key)?.label ?? "Technology";
  const techCards = (list: typeof related) => (
    <ul className="tech-grid" style={{ marginTop: 20 }}>
      {list.map((x) => (
        <li key={x.slug} className="panel tech-item">
          <p className="eyebrow">{catLabel(x.category)}</p>
          <h3 style={{ marginTop: 6 }}><Link href={`/technologies/${x.slug}`} className="accent">{x.name}</Link></h3>
          <p className="muted" style={{ marginTop: 8, fontSize: "0.92rem" }}>{x.summary}</p>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="container section" style={{ paddingTop: "clamp(24px, 4vw, 56px)" }}>
      <JsonLd data={breadcrumbLd([{ name: "Home", path: "/" }, { name: "Technologies", path: "/technologies" }, { name: t.name, path: `/technologies/${t.slug}` }])} />
      <JsonLd data={technologyVideoLd(c, t)} />
      {/* Only the questions shown on this page (the same text is in the <details> below). */}
      <JsonLd data={faqLd(faqs)} />
      <nav aria-label="Breadcrumb" className="muted" style={{ fontSize: "0.85rem" }}>
        <Link href="/technologies">Technologies</Link> / {cat.label} / <span aria-current="page" style={{ color: "#fff" }}>{t.name}</span>
      </nav>

      <div className="detail-grid">
        <div className="stack" style={{ ["--stack" as string]: "1.25rem" }}>
          <p className="eyebrow">{cat.label} · digital art</p>
          <h1>{t.name}</h1>
          <p className="lede">{intro || t.summary}</p>
          {/* The editor's short answer: plain server-rendered text, so search engines and AI assistants can quote what this is without running the page. */}
          {shortAnswer && shortAnswer !== (intro || t.summary) && <p className="muted">{shortAnswer}</p>}
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <AddToBrief slug={t.slug} name={t.name} />
            <Link href={`/contact?tech=${t.slug}`} className="btn" data-tech-enquire>Enquire about this technology</Link>
          </div>
          {tags.length > 0 && (
            <ul className="td-tags" aria-label="Tags" data-tech-tags>
              {tags.map((d) => <li key={d.key}><Link href={`/technologies?tags=${encodeURIComponent(d.key)}`} className="chip">{d.label}</Link></li>)}
            </ul>
          )}
        </div>
        {t.slug === "tri-helix" ? <TriHelixDemo /> : media[0] ? <div style={{ position: "relative", aspectRatio: "4 / 3", borderRadius: 14, overflow: "hidden" }}><Photo id={media[0]} sizes="(max-width: 900px) 100vw, 560px" priority /></div> : <div className="tech-art" aria-hidden="true"><TechForm slug={t.slug} size={260} /></div>}
      </div>

      {t.video && (
        <section className="section" style={{ paddingBottom: 0 }} aria-label={`${t.name} video`}>
          <VideoPlayer video={t.video} title={t.name} posterImageId={t.media?.[0]} />
        </section>
      )}

      {body && (
        <section className="td-sec" data-tech-section="what">
          <h2>What it does</h2>
          <div className="td-body"><Markdown source={body} className="md prose" /></div>
        </section>
      )}

      {interaction && (
        <section className="td-sec" data-tech-section="interaction">
          <h2>How visitors interact with it</h2>
          <div className="td-body"><Markdown source={interaction} className="md prose" /></div>
        </section>
      )}

      {howItWorks && (
        <section className="td-sec" data-tech-section="how">
          <h2>How it works</h2>
          <div className="td-body"><Markdown source={howItWorks} className="md prose" /></div>
        </section>
      )}

      {useCases.length > 0 && (
        <section className="td-sec" data-tech-section="applications">
          <h2>Ideal applications</h2>
          <ul className="td-list">{useCases.map((u) => <li key={u}>{u}</li>)}</ul>
        </section>
      )}

      {suitable.length > 0 && (
        <section className="td-sec" data-tech-section="suitable">
          <h2>Suitable for</h2>
          <ul className="td-pills">{suitable.map((o) => <li key={o.value}>{o.label}</li>)}</ul>
        </section>
      )}

      {customisation && (
        <section className="td-sec" data-tech-section="customisation">
          <h2>Customisation possibilities</h2>
          <div className="td-body"><Markdown source={customisation} className="md prose" /></div>
        </section>
      )}

      {specs.length > 0 && (
        <section className="td-sec" data-tech-section="specs">
          <h2>Technical specifications</h2>
          <dl className="td-specs">{specs.map((s, i) => <div key={`${s.label}-${i}`}><dt>{s.label}</dt><dd>{s.value}{s.unit?.trim() ? ` ${s.unit.trim()}` : ""}</dd></div>)}</dl>
        </section>
      )}

      {requirements && (
        <section className="td-sec" data-tech-section="requirements">
          <h2>Space and installation requirements</h2>
          <div className="td-body"><Markdown source={requirements} className="md prose" /></div>
        </section>
      )}

      {(markets.length > 0 || availabilityNote) && (
        <section className="td-sec" data-tech-section="availability">
          <h2>Available in</h2>
          {markets.length > 0 && <ul className="td-pills">{markets.map((o) => <li key={o.value}>{o.label}</li>)}</ul>}
          {availabilityNote && <p className="muted td-note">{availabilityNote}</p>}
        </section>
      )}

      {media.length > 1 && (
        <section className="td-sec">
          <h2>Gallery</h2>
          <div className="three" style={{ marginTop: 16 }}>{media.slice(1).map((id) => <div key={id} style={{ position: "relative", aspectRatio: "4 / 3", overflow: "hidden", borderRadius: 12 }}><Photo id={id} sizes="(max-width: 900px) 100vw, 400px" /></div>)}</div>
        </section>
      )}

      {projects.length > 0 && (
        <section className="td-sec" data-tech-section="projects">
          <h2>See it in action</h2>
          <ul className="tech-grid" style={{ marginTop: 20 }}>
            {projects.map((p) => (
              <li key={p.slug} className="panel tech-item">
                <p className="eyebrow">{[p.location, p.year].filter(Boolean).join(" · ")}</p>
                <h3 style={{ marginTop: 6 }}>{p.title}</h3>
                <p className="muted" style={{ marginTop: 8, fontSize: "0.92rem" }}>{p.summary}</p>
                <Link href={`/work/${p.slug}`} className="accent" style={{ marginTop: "auto", paddingTop: 14 }} aria-label={`${p.caseStudy ? "Read case study" : "View project"}: ${p.title}`}>
                  {p.caseStudy ? "Read case study →" : "View project →"}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {related.length > 0 && (
        <section className="td-sec" data-tech-section="related">
          <h2>Related technologies</h2>
          {techCards(related)}
        </section>
      )}

      {sameApplication.length > 0 && (
        <section className="td-sec" data-tech-section="same-application">
          <h2>Other experiences for the same kind of project</h2>
          {techCards(sameApplication)}
        </section>
      )}

      {faqs.length > 0 && (
        <section className="td-sec" data-tech-section="faqs">
          <h2>Questions about {t.name}</h2>
          <div className="td-faqs">
            {faqs.map((f) => (
              <details key={f.slug} className="panel">
                <summary>{f.question}</summary>
                <div><Markdown source={f.answer} /></div>
              </details>
            ))}
          </div>
        </section>
      )}

      <aside className="panel td-cta" aria-label="Enquire">
        <div>
          <h2>Considering {t.name} for a project?</h2>
          <p className="muted" style={{ marginTop: 6 }}>Tell us about the space, the audience and the date, and we will come back with what is possible.</p>
        </div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <AddToBrief slug={t.slug} name={t.name} />
          <Link href={`/contact?tech=${t.slug}`} className="btn btn-primary" data-tech-enquire-bottom>Enquire about this technology</Link>
        </div>
      </aside>
    </div>
  );
}
