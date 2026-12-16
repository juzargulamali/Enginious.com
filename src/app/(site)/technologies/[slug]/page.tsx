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
  const techCards = (list: typeof related) => (
    <ul className="tech-grid">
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
        {t.slug === "tri-helix" ? <TriHelixDemo /> : media[0] ? <div style={{ position: "relative", aspectRatio: "4 / 3", borderRadius: 14, overflow: "hidden" }}><Photo id={media[0]} sizes="(max-width: 900px) 100vw, 560px" priority /></div> : <div className="tech-art" aria-hidden="true"><TechForm slug={t.slug} size={260} /></div>}
      </div>

      {t.video && (
        <section className="td-sec" aria-label={`${t.name} video`}>
          <VideoPlayer video={t.video} title={t.name} posterImageId={t.media?.[0]} />
        </section>
      )}

      {body && (
        <section className="td-sec" data-tech-section="what">
          <h2>What it does</h2>
          <div className="td-body"><Markdown source={body} className="md prose" /></div>
        </section>
      )}

      {extra.map((x) => (
        <section className="td-sec" data-tech-section="more" key={x.title}>
          <h2>{x.title}</h2>
          <div className="td-body"><Markdown source={x.md} className="md prose" /></div>
        </section>
      ))}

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
          <h2>{markets.length > 0 ? "Available in" : "Availability"}</h2>
          {markets.length > 0 && <ul className="td-pills">{markets.map((o) => <li key={o.value}>{o.label}</li>)}</ul>}
          {availabilityNote && <p className="muted td-note">{availabilityNote}</p>}
        </section>
      )}

      {media.length > 1 && (
        <section className="td-sec">
          <h2>Gallery</h2>
          <div className="three td-gallery">{media.slice(1).map((id) => <div key={id} style={{ position: "relative", aspectRatio: "4 / 3", overflow: "hidden", borderRadius: 12 }}><Photo id={id} sizes="(max-width: 900px) 100vw, 400px" /></div>)}</div>
        </section>
      )}

      {projects.length > 0 && (
        <section className="td-sec" data-tech-section="projects">
          <h2>See it in action</h2>
          <ul className="tech-grid">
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
