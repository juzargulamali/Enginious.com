import { TechStage } from "@/components/gallery/TechStage";
import { galleryData } from "@/lib/gallery-data";
import { VideoPlayer } from "@/components/video/VideoPlayer";
import { placeYear } from "@/lib/projectMeta";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AddToBrief } from "@/components/AddToBrief";
import { JsonLd } from "@/components/JsonLd";
import { Markdown } from "@/components/Markdown";
import { Photo } from "@/components/Photo";
import { TechPicture } from "@/components/TechPicture";
import { DemoFrame } from "@/components/demos/DemoFrame";
import { CardMedia } from "@/components/video/CardMedia";
import { PreviewProvider } from "@/components/video/PreviewProvider";
import "@/components/TechCatalogue.css";
import "@/components/techdetail.css";
import { demoFor } from "@/lib/demos";
import { getContent } from "@/lib/content/load";
import { parseMarkdown, toPlainText, type Block, type Inline } from "@/lib/markdown";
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

// ---- rendering rules (shared by every technology, old fields or new)
/** Text as a visitor would compare it: plain, lower case, no punctuation or extra spaces. */
const norm = (s: string | undefined) => toPlainText(s ?? "", 5000).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** True when Markdown would draw something a visitor can see (a rule, an empty heading or stray markup does not count). */
function blockText(b: Block): string {
  const inl = (xs: Inline[]): string => xs.map((n) => ("v" in n ? n.v : inl(n.c))).join("");
  return b.t === "ul" || b.t === "ol" ? b.items.map(inl).join(" ") : b.t === "hr" || b.t === "youtube" ? "" : inl(b.c);
}
const visible = (source: string) => parseMarkdown(source).some((b) => b.t === "youtube" || norm(blockText(b)) !== "");
/**
 * A long-text field ready to render under `heading`, or "" when there is nothing to show. Drops paragraphs that only repeat what the page
 * already says (`said`: introduction, short answer, summary) and a leading heading that repeats the section's own title, so a section
 * never opens with its heading printed twice or with a sentence the visitor has just read.
 */
function sectionText(source: string | undefined, heading: string, said: (string | undefined)[]): string {
  const seen = new Set(said.map(norm).filter(Boolean));
  const own = norm(heading);
  const parts = (source ?? "").split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean)
    .filter((part) => { const n = norm(part.replace(/^#{1,6}\s*/, "")); return n !== "" && !seen.has(n) && !(/^#{1,6}\s/.test(part) && n === own); });
  const out = parts.join("\n\n");
  return visible(out) ? out : "";
}

/**
 * Older records keep everything in the one Description field, with their own "## How visitors interact" or "## Suitable applications"
 * headings. Printing that under a "What it does" heading gave a heading with nothing beneath it but another heading, and a second
 * applications section further down. The description is therefore split at its level-2 headings: text before the first heading is
 * "What it does"; a part whose heading names a section this page already has joins that section; any other part is a section of its own.
 */
type Slot = "interaction" | "how" | "applications" | "customisation" | "requirements";
const SLOT_OF: [RegExp, Slot][] = [
  [/^how (visitors|people|guests) interact/, "interaction"], [/^how it works/, "how"],
  [/^(suitable|ideal|typical) (applications|uses)|^applications$|^use cases$|^suitable for$|^where it (fits|works)/, "applications"],
  [/^customi[sz]ation/, "customisation"], [/requirements$/, "requirements"],
];
function splitDescription(body: string): { lead: string; slots: Partial<Record<Slot, string>>; extra: { title: string; md: string }[] } {
  const out = { lead: "", slots: {} as Partial<Record<Slot, string>>, extra: [] as { title: string; md: string }[] };
  let title: string | null = null, buf: string[] = [];
  const flush = () => {
    const md = buf.join("\n").trim(); buf = [];
    if (title === null) { out.lead = md; return; }
    const slot = SLOT_OF.find(([re]) => re.test(norm(title!)))?.[1];
    if (slot) out.slots[slot] = [out.slots[slot], md].filter(Boolean).join("\n\n");
    else if (visible(md)) out.extra.push({ title: toPlainText(title, 120), md });
  };
  for (const line of body.split("\n")) {
    const h = /^##\s+(.+?)\s*#*$/.exec(line.trim());
    if (h) { flush(); title = h[1]; } else buf.push(line);
  }
  flush();
  return out;
}

export default async function TechnologyPage({ params }: PageProps<"/technologies/[slug]">) {
  const { slug } = await params;
  const c = await getContent();
  const t = c.technologies.find((x) => x.slug === slug);
  if (!t) notFound();
  const cat = c.techCategories.find((x) => x.key === t.category) ?? { key: "", label: "Technology", blurb: "" }; // an unknown category is not shown as another one
  // The first paragraph of the description is the introduction when it is plain prose; the rest is the body ("What it does").
  // A description that opens with a heading or a list has no introduction paragraph: the summary introduces the page and all of it is body.
  const paras = (t.description ?? "").split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
  const first = paras[0] ? parseMarkdown(paras[0]) : [];
  const introIsProse = first.length === 1 && first[0].t === "p";
  const intro = introIsProse ? toPlainText(paras[0], 2000) : "";
  const lede = intro || t.summary;
  const media = (t.media ?? []).filter((id) => c.images[id]);
  const answer = c.shortAnswers.technology[t.slug];
  const shortAnswer = answer && norm(answer) !== norm(lede) ? answer : undefined;
  const said = [lede, shortAnswer, t.summary];

  // Every section below is shown only when it has something a visitor can see: nothing is estimated, an empty or repeated field leaves
  // no heading behind, and no sentence is printed twice.
  const desc = splitDescription((introIsProse ? paras.slice(1) : paras).join("\n\n"));
  const both = (fromDescription: string | undefined, field: string | undefined) => [fromDescription, field].filter(Boolean).join("\n\n"); // sectionText drops a repeat
  const once = (md: string, heading: string) => { const seen = new Set<string>(); return sectionText(md.split(/\n\s*\n/).filter((x) => { const n = norm(x); if (seen.has(n)) return false; seen.add(n); return true; }).join("\n\n"), heading, said); };
  const body = once(desc.lead, "What it does");
  const interaction = once(both(desc.slots.interaction, t.interaction), "How visitors interact with it"), howItWorks = once(both(desc.slots.how, t.howItWorks), "How it works");
  const customisation = once(both(desc.slots.customisation, t.customisation), "Customisation possibilities"), requirements = once(both(desc.slots.requirements, t.requirements), "Space and installation requirements");
  const applicationsText = once(desc.slots.applications ?? "", "Ideal applications");
  const extra = desc.extra.map((x) => ({ title: x.title, md: once(x.md, x.title) })).filter((x) => x.md);
  const availabilityNote = (t.availabilityNote ?? "").trim();
  const useCases = [...new Map((t.useCases ?? []).map((u) => u.trim()).filter(Boolean).map((u) => [norm(u), u])).values()].filter((u) => norm(u) !== "");
  const hasApplications = !!applicationsText || useCases.length > 0;
  const suitable = PROJECT_TYPE_OPTS.filter((o) => (t.eventTypes ?? []).includes(o.value));
  const markets = MARKET_OPTS.filter((o) => (t.markets ?? []).includes(o.value));
  const specs = (t.specs ?? []).filter((s) => s.label?.trim() && s.value?.trim());
  const tags = c.techTags.filter((d) => (t.tags ?? []).includes(d.key));
  const projects = projectsForTechnology(t, c.projects);
  const related = relatedTechnologies(t, c.technologies, 4).map((x) => x.item);
  const sameApplication = sameApplicationTechnologies(t, c.technologies, related.map((x) => x.slug));
  const faqs = faqsFor(c.faqs, "technologies", t.slug);
  const catLabel = (key: string) => c.techCategories.find((x) => x.key === key)?.label ?? "Technology";
  // The picture fields only (what TechPicture needs), so nothing else of a record is sent to the browser.
  const pic = (x: typeof t) => ({ slug: x.slug, name: x.name, category: x.category, cover: x.cover, media: x.media, showcaseImage: x.showcaseImage, cardStyle: x.cardStyle });
  const techCards = (list: typeof related) => (
    <ul className="tech-grid td-cards">
      {list.map((x) => (
        <li key={x.slug} className="tcard">
          <div className="tcard-media"><TechPicture tech={pic(x)} sizes="(max-width: 700px) 100vw, 320px" /></div>
          <div className="tcard-body">
            <p className="eyebrow">{catLabel(x.category)}</p>
            <h3><Link href={`/technologies/${x.slug}`} className="tcard-link">{x.name}</Link></h3>
            <p className="tcard-sum">{x.summary}</p>
          </div>
        </li>
      ))}
    </ul>
  );
  // The interactive demonstration: chosen in the CMS, or the automatic match for this technology; hidden when the editor says so.
  const demo = demoFor(t);
  const demoImages = (t.demoMedia ?? []).map((id) => c.images[id]).filter(Boolean).map((a) => `${a.src}-${a.widths[a.widths.length - 1]}.webp`);
  // The first picture is the page's opening picture; the others are the photographs "in use".
  const heroId = [t.cover, ...media, t.showcaseImage].find((id) => id && c.images[id]);
  const inUse = media.filter((id) => id !== heroId);
  // The Experience gallery (lib/gallery.ts). With media, the demonstration stage replaces the opening picture, the video and "In use"; without, the page is exactly as before.
  const gal = galleryData(t, c.images);
  const staged = gal.items.length > 0;

  return (
    <div className="container section" style={{ paddingTop: "clamp(24px, 4vw, 56px)" }}>
      <JsonLd data={breadcrumbLd([{ name: "Home", path: "/" }, { name: "Technologies", path: "/technologies" }, { name: t.name, path: `/technologies/${t.slug}` }])} />
      <JsonLd data={technologyVideoLd(c, t)} />
      {/* Only the questions shown on this page (the same text is in the <details> below). */}
      <JsonLd data={faqLd(faqs)} />
      <nav aria-label="Breadcrumb" className="muted" style={{ fontSize: "0.85rem" }}>
        <Link href="/technologies">Technologies</Link> / {cat.label} / <span aria-current="page" style={{ color: "#fff" }}>{t.name}</span>
      </nav>

      <div className="detail-grid" data-solo={staged || undefined}>
        <div className="stack" style={{ ["--stack" as string]: "1.25rem" }}>
          <p className="eyebrow">{cat.label}</p>
          <h1 className="td-title">{t.name}</h1>
          <p className="lede">{lede}</p>
          {/* The editor's short answer: plain server-rendered text, so search engines and AI assistants can quote what this is without running the page. */}
          {shortAnswer && <p className="muted">{shortAnswer}</p>}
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
        {!staged && <div className="td-hero-pic" data-tech-hero><TechPicture tech={pic(t)} sizes="(max-width: 860px) 100vw, 600px" priority /></div>}
      </div>

      {staged && (
        <section className="td-sec td-stage" aria-label={`${t.name} media`} data-tech-section="gallery"><TechStage data={gal} title={t.name} /></section>
      )}

      {t.video && !staged && (
        <section className="td-sec td-video" aria-label={`${t.name} video`} data-tech-section="video">
          <VideoPlayer video={t.video} title={t.name} posterImageId={t.cover ?? t.media?.[0]} />
        </section>
      )}

      {demo && (
        <section className="td-sec" data-tech-section="demo">
          <h2>Try the idea</h2>
          <DemoFrame type={demo} name={t.name} images={demoImages} />
        </section>
      )}

      {body && (
        <section className="td-sec td-split" data-tech-section="what">
          <h2>What it does</h2>
          <div className="td-body"><Markdown source={body} className="md prose" /></div>
        </section>
      )}

      {extra.map((x) => (
        <section className="td-sec td-split" data-tech-section="more" key={x.title}>
          <h2>{x.title}</h2>
          <div className="td-body"><Markdown source={x.md} className="md prose" /></div>
        </section>
      ))}

      {interaction && (
        <section className="td-sec td-split" data-tech-section="interaction">
          <h2>How visitors interact with it</h2>
          <div className="td-body"><Markdown source={interaction} className="md prose" /></div>
        </section>
      )}

      {howItWorks && (
        <section className="td-sec td-split" data-tech-section="how">
          <h2>How it works</h2>
          <div className="td-body"><Markdown source={howItWorks} className="md prose" /></div>
        </section>
      )}

      {/* One section for "where it fits": the editor's ideal applications and the kinds of project it suits. Either part alone is a
          complete section under its own heading; together the project kinds sit under the applications as a labelled row. */}
      {(hasApplications || suitable.length > 0) && (
        <section className="td-sec" data-tech-section={hasApplications ? "applications" : "suitable"}>
          <h2>{hasApplications ? "Ideal applications" : "Suitable for"}</h2>
          {applicationsText && <div className="td-body"><Markdown source={applicationsText} className="md prose" /></div>}
          {useCases.length > 0 && <ul className="td-list">{useCases.map((u) => <li key={u}>{u}</li>)}</ul>}
          {suitable.length > 0 && (hasApplications ? (
            <div className="td-sub" data-tech-section="suitable">
              <h3>Suitable for</h3>
              <ul className="td-pills">{suitable.map((o) => <li key={o.value}>{o.label}</li>)}</ul>
            </div>
          ) : <ul className="td-pills">{suitable.map((o) => <li key={o.value}>{o.label}</li>)}</ul>)}
        </section>
      )}

      {customisation && (
        <section className="td-sec td-split" data-tech-section="customisation">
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
        <section className="td-sec td-split" data-tech-section="requirements">
          <h2>Space and installation requirements</h2>
          <div className="td-body"><Markdown source={requirements} className="md prose" /></div>
        </section>
      )}

      {(markets.length > 0 || availabilityNote) && (
        <section className="td-sec" data-tech-section="availability">
          <h2>{markets.length > 0 ? "Available in" : "Availability"}</h2>
          {markets.length > 0 && <ul className="td-pills">{markets.map((o) => <li key={o.value}>{o.label}</li>)}</ul>}
          {availabilityNote && <p className="muted td-note">{availabilityNote}</p>}
        </section>
      )}

      {inUse.length > 0 && !staged && (
        <section className="td-sec" data-tech-section="gallery">
          <h2>In use</h2>
          <div className="td-gallery" data-n={Math.min(inUse.length, 4)}>{inUse.map((id) => <div key={id} className="td-shot"><Photo id={id} sizes="(max-width: 900px) 100vw, 640px" /></div>)}</div>
        </section>
      )}

      {projects.length > 0 && (
        <section className="td-sec" data-tech-section="projects">
          <h2>See it in action</h2>
          <PreviewProvider>
            <ul className="tech-grid td-cards">
              {projects.map((p) => (
                <li key={p.slug} className="tcard" data-vcard>
                  <div className="tcard-media td-proj-media"><CardMedia id={`tp-${p.slug}`} title={p.title} video={p.video} cover={p.cover} media={p.media} panel={{ eyebrow: p.sector, text: p.location || p.title }} /></div>
                  <div className="tcard-body">
                    <p className="eyebrow">{placeYear(p)}</p>
                    <h3><Link href={`/work/${p.slug}`} className="tcard-link" aria-label={`${p.caseStudy ? "Read case study" : "View project"}: ${p.title}`}>{p.title}</Link></h3>
                    <p className="tcard-sum">{p.summary}</p>
                    <div className="tcard-foot"><span className="tcard-go" aria-hidden="true">{p.caseStudy ? "Read case study →" : "View project →"}</span></div>
                  </div>
                </li>
              ))}
            </ul>
          </PreviewProvider>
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
