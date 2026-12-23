import type { Metadata } from "next";
import { placeYear } from "@/lib/projectMeta";
import Link from "next/link";
import { notFound } from "next/navigation";
import "./build.css";
import { JsonLd } from "@/components/JsonLd";
import { Markdown } from "@/components/Markdown";
import { Photo } from "@/components/Photo";
import { SoloVideo } from "@/components/SoloVideo";
import { TechPicture } from "@/components/TechPicture";
import { BuildJourney } from "@/components/build/BuildJourney";
import { CompareSlider } from "@/components/build/CompareSlider";
import { StageDiagram, hasStageDiagram } from "@/components/build/StageDiagram";
import { getContent } from "@/lib/content/load";
import { breadcrumbLd } from "@/lib/seo/jsonld";
import { buildMetadata } from "@/lib/seo/metadata";
import type { BuildStage, SiteContent } from "@/lib/content/types";

export async function generateMetadata(): Promise<Metadata> {
  return buildMetadata({ path: "/inside-the-build", title: "Inside the Build", description: "How Enginious takes a project from concept to delivered experience, stage by stage." });
}

const two = (n: number) => String(n).padStart(2, "0");
// The main picture spans the content column; beside the annotations (wide screens) it is narrower.
const MAIN_SIZES = "(max-width: 999px) 100vw, (max-width: 1279px) calc(100vw - 380px), 620px";
const STRIP_SIZES = "(max-width: 600px) 70vw, 280px";

/**
 * One stage. Everything a visitor reads comes from the CMS; the only fixed strings are neutral labels. Each block is left out when it
 * has nothing to show, and one main visual is chosen: comparison, else photographs, else the built-in drawing (labelled as an
 * illustration), else none.
 */
function Stage({ stage, index, total, c }: { stage: BuildStage; index: number; total: number; c: SiteContent }) {
  const first = index === 0;
  const compare = stage.compare && c.images[stage.compare.before] && c.images[stage.compare.after] ? stage.compare : undefined;
  const photos = stage.gallery.filter((g) => c.images[g.id]);
  const lead = compare ? undefined : photos[0];
  const strip = compare ? photos : photos.slice(1);
  const drawing = !compare && !lead && hasStageDiagram(stage.diagram);
  const hasVisual = !!compare || !!lead || drawing;
  const points = stage.points.filter((p) => p.title.trim() !== "");
  const facts = stage.facts.filter((f) => f.label.trim() !== "" && f.value.trim() !== "");
  const techs = stage.technologies.flatMap((slug) => c.technologies.find((t) => t.slug === slug) ?? []);
  const projects = stage.projects.flatMap((slug) => c.projects.find((p) => p.slug === slug) ?? []);
  const headingId = `stage-${stage.slug}-title`;

  return (
    <section id={`stage-${stage.slug}`} className="ib-stage" data-build-stage={stage.slug} aria-labelledby={headingId}>
      <header className="ib-stage-head">
        <p className="ib-stage-no"><span className="ib-stage-no-label">Stage</span> <span className="ib-stage-no-n">{two(index + 1)}</span><span className="ib-stage-no-of" aria-hidden="true"> / {two(total)}</span></p>
        <h2 id={headingId}>{stage.title}</h2>
        {stage.summary && <p className="lede ib-stage-sum">{stage.summary}</p>}
        {stage.body && <div className="ib-body"><Markdown source={stage.body} /></div>}
      </header>

      {(hasVisual || strip.length > 0 || stage.video || points.length > 0) && (
        <div className="ib-show" data-visual={hasVisual ? "" : undefined} data-points={points.length > 0 ? "" : undefined}>
          {(hasVisual || strip.length > 0 || stage.video) && (
            <div className="ib-media">
              {compare && <CompareSlider before={compare.before} after={compare.after} beforeLabel={compare.beforeLabel} afterLabel={compare.afterLabel} sizes={MAIN_SIZES} priority={first} />}
              {lead && (
                <figure className="ib-lead" data-build-photo>
                  <div className="ib-frame"><Photo id={lead.id} sizes={MAIN_SIZES} priority={first} /></div>
                  {lead.caption && <figcaption className="ib-cap">{lead.caption}</figcaption>}
                </figure>
              )}
              {drawing && (
                <div className="ib-frame ib-drawing" data-build-diagram={stage.diagram}>
                  <StageDiagram kind={stage.diagram} />
                  <span className="ib-tag" data-illustration>Illustration</span>
                </div>
              )}
              {strip.length > 0 && (
                <ul className="ib-strip" data-build-gallery aria-label={`Photographs: ${stage.title}`} tabIndex={strip.length > 1 ? 0 : undefined}>
                  {strip.map((g) => (
                    <li key={g.id} className="ib-strip-item">
                      <figure>
                        <div className="ib-frame ib-frame-sm"><Photo id={g.id} sizes={STRIP_SIZES} /></div>
                        {g.caption && <figcaption className="ib-cap">{g.caption}</figcaption>}
                      </figure>
                    </li>
                  ))}
                </ul>
              )}
              {stage.video && <div className="ib-video" data-build-video><SoloVideo video={stage.video} title={stage.title} posterImageId={stage.videoPoster} /></div>}
            </div>
          )}
          {points.length > 0 && (
            <div className="ib-notes">
              <h3 className="ib-label">What happens here</h3>
              <ol className="ib-points" data-build-points>
                {points.map((p, i) => (
                  <li key={`${i}-${p.title}`} className="ib-point">
                    <span className="ib-point-n" aria-hidden="true">{i + 1}</span>
                    <p className="ib-point-t">{p.title}</p>
                    {p.body && <p className="ib-point-b">{p.body}</p>}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}

      {facts.length > 0 && (
        <div className="ib-block">
          <h3 className="ib-label">Supporting facts</h3>
          <dl className="ib-facts" data-build-facts>
            {facts.map((f, i) => <div key={`${i}-${f.label}`} className="ib-fact"><dt>{f.label}</dt><dd>{f.value}</dd></div>)}
          </dl>
        </div>
      )}

      {techs.length > 0 && (
        <div className="ib-block">
          <h3 className="ib-label">Technologies involved</h3>
          <ul className="ib-cards" data-build-techs>
            {techs.map((t) => (
              <li key={t.slug}>
                <Link href={`/technologies/${t.slug}`} className="ib-card">
                  <span className="ib-card-pic ib-card-pic-tech"><TechPicture tech={t} sizes="(max-width: 600px) 50vw, 220px" /></span>
                  <span className="ib-card-body"><span className="ib-card-title">{t.name}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {projects.length > 0 && (
        <div className="ib-block">
          <h3 className="ib-label">Seen in these projects</h3>
          <ul className="ib-cards ib-cards-wide" data-build-projects>
            {projects.map((p) => {
              const cover = [p.cover, ...(p.media ?? [])].find((id) => id && c.images[id]);
              const meta = placeYear(p);
              return (
                <li key={p.slug}>
                  <Link href={`/work/${p.slug}`} className="ib-card">
                    {cover && <span className="ib-card-pic"><Photo id={cover} sizes="(max-width: 600px) 100vw, 320px" /></span>}
                    <span className="ib-card-body">
                      {meta && <span className="ib-card-meta">{meta}</span>}
                      <span className="ib-card-title">{p.title}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

export default async function InsideTheBuild() {
  const c = await getContent();
  if (!c.build.live) notFound();
  const { stages } = c.build;
  const title = c.build.title ?? "Inside the Build";

  return (
    <div className="ib">
      <JsonLd data={breadcrumbLd([{ name: "Home", path: "/" }, { name: title, path: "/inside-the-build" }])} />
      <header className="container ib-head">
        <p className="eyebrow">How we build</p>
        <h1>{title}</h1>
        {c.build.intro && <p className="lede ib-intro">{c.build.intro}</p>}
      </header>

      <BuildJourney stages={stages.map((s) => ({ slug: s.slug, title: s.title }))}>
        {stages.map((s, i) => <Stage key={s.slug} stage={s} index={i} total={stages.length} c={c} />)}
      </BuildJourney>

      <section className="container ib-cta" aria-label="Next steps">
        <Link href="/contact" className="btn btn-primary">Start a project →</Link>
        <Link href="/technologies" className="btn">Explore technologies</Link>
      </section>
    </div>
  );
}
