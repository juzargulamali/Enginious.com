import type { Metadata } from "next";
import { CompanyFigures } from "@/components/home/CompanyFigures";
import { placeYear } from "@/lib/projectMeta";
import Link from "next/link";
import "./home.css";
import "@/components/neon/neon.css";
import { ClientsField } from "@/components/home/ClientsField";
import { EvidenceFilm } from "@/components/home/EvidenceFilm";
import { FilmFacade } from "@/components/home/FilmFacade";
import { FinalCTA } from "@/components/home/FinalCTA";
import { TeamGallery } from "@/components/home/TeamGallery";
import { PortalCard } from "@/components/home/PortalCard";
import { ShowreelHero } from "@/components/home/ShowreelHero";
import { ShowroomTeaser } from "@/components/home/ShowroomTeaser";
import { Testimonials } from "@/components/home/Testimonials";
import { TowerSection } from "@/components/home/TowerSection";
import { Edge } from "@/components/neon/Edge";
import { NeonController } from "@/components/neon/NeonController";
import { SceneHead } from "@/components/neon/SceneHead";
import { Spine } from "@/components/neon/Spine";
import { TechForm } from "@/components/TechForm";
import { PlacesMap } from "@/components/PlacesMap";
import { Photo } from "@/components/Photo";
import { resolveShowreel, YOUTUBE } from "@/content/media";
import { sampleTestimonials } from "@/content/testimonials";
import { JsonLd } from "@/components/JsonLd";
import { getContent } from "@/lib/content/load";
import { organizationLd, websiteLd } from "@/lib/seo/jsonld";
import { buildMetadata } from "@/lib/seo/metadata";

// Fictional sample testimonials exist only on non-production builds (never on production or once indexing is enabled).
const SAMPLES_ALLOWED = process.env.ALLOW_INDEXING !== "true" && process.env.VERCEL_ENV !== "production";

export async function generateMetadata(): Promise<Metadata> {
  return buildMetadata({ path: "/", pageKey: "home" });
}

const REEL_SLUGS = ["global-health-exhibition", "dubai-air-show", "cityscape", "whx", "leap", "fifa-arab-cup"];
const REEL_FORM: Record<string, string> = { "global-health-exhibition": "tri-helix", "dubai-air-show": "immersive-room", cityscape: "robotic-arm", whx: "dna-xs", leap: "holofan", "fifa-arab-cup": "ar-vr" };

export default async function Home() {
  const c = await getContent();
  const base = resolveShowreel();
  const reelId = c.settings.showreelYoutubeId ?? YOUTUBE.showreel;
  const filmId = c.settings.filmYoutubeId ?? YOUTUBE.film;
  const posterAsset = c.settings.showreelPoster ? c.images[c.settings.showreelPoster] : undefined;
  const poster = posterAsset ? `${posterAsset.src}-${posterAsset.widths[posterAsset.widths.length - 1]}.webp` : base.poster.startsWith("https://i.ytimg.com") ? `https://i.ytimg.com/vi/${reelId}/maxresdefault.jpg` : base.poster;
  const mp4 = c.settings.showreelMp4Url ?? base.mp4;
  const showreel = { ...base, youtubeId: reelId, poster, mp4, mode: mp4 || base.webm ? ("file" as const) : ("youtube" as const) };
  // Selected projects: the CMS "featured" ones first, then the long-standing default picks, up to six.
  const byFeatured = c.projects.filter((p) => p.featured);
  const picks = [...byFeatured, ...REEL_SLUGS.map((s) => c.projects.find((p) => p.slug === s)).filter((p): p is NonNullable<typeof p> => !!p)];
  const REEL = [...new Map(picks.map((p) => [p.slug, p])).values()].slice(0, 6);
  // Capability cards open the matching offering on the Solutions page; these three anchors always exist there.
  const capHref = { events: "/solutions#events", centres: "/solutions#experience-centres", permanent: "/solutions#permanent-installations" };
  const techName = (s: string) => c.technologies.find((t) => t.slug === s)?.name;
  // A project card shows its chosen cover, else its first public photograph; without either it keeps the line drawing.
  const pic = (p: (typeof c.projects)[number]) => [p.cover, ...(p.media ?? [])].find((id) => id && c.images[id]);
  return (
    <>
      <JsonLd data={organizationLd(c)} />
      <JsonLd data={websiteLd(c)} />
      {/* connect early so the poster and player start sooner (React hoists these into <head>) */}
      <link rel="preconnect" href="https://i.ytimg.com" />
      <link rel="preconnect" href="https://www.youtube-nocookie.com" />
      <ShowreelHero cfg={showreel} />
      <NeonController />
      <CompanyFigures figures={c.settings.companyFigures} />

      <div className="scenes">
        <Spine />

        {/* ---- 1. what we deliver ---- */}
        <section id="capabilities" className="scene home-sec home-band" aria-labelledby="cap-h">
          <div className="container">
            <SceneHead eyebrow="What we deliver" title="Everything an experience needs." id="cap-h">
              <p className="lede" style={{ marginTop: "1.1rem" }}>
                From the first idea to the last day on site: one team for strategy, content, software, hardware and delivery.
              </p>
            </SceneHead>
            <div className="cap-grid" data-trace-scope>
              <PortalCard n="01" title="Events, exhibitions & activations" blurb="Technology and content for stands, roadshows and brand moments, built to draw a crowd and keep it." tags={["Experience design", "Interactive applications", "Digital content"]} form="kinetic-wall-ceiling" href={capHref.events} edge="perimeter" slot="capEvents" />
              <PortalCard n="02" title="Experience centres" blurb="Immersive, interactive spaces that explain a brand, product or place." tags={["Immersive rooms", "Interactive tables", "Touch & Throw"]} form="immersive-room" href={capHref.centres} edge="left" slot="capCentres" />
              <PortalCard n="03" title="Permanent installations" blurb="Experiential spaces tailored to your needs, with maintenance and support that keeps them running." tags={["Kinetic displays", "Content", "Maintenance & support"]} form="tri-helix" href={capHref.permanent} edge="bottom-right" slot="capPermanent" />
            </div>
            <ul className="cap-more">
              <li><TechForm slug="touch-and-throw" size={52} /><span><b>Interactive software &amp; content</b>Unity and Unreal applications, 2D and 3D content.</span></li>
              <li><TechForm slug="robotic-arm" size={52} /><span><b>Engineering &amp; integration</b>Mechatronics, product design and hardware/software integration.</span></li>
              <li><TechForm slug="circular-dial" size={52} /><span><b>Operation &amp; maintenance</b>After-sales support and dedicated maintenance contracts.</span></li>
            </ul>
          </div>
        </section>

        {/* ---- 2. engineering experiences (the tower) ---- */}
        <section id="engineering" className="scene tower-scene home-sec" aria-labelledby="eng-h">
          <div className="container">
            <SceneHead eyebrow="Engineering experiences" title="From idea to installation, in one turn." id="eng-h">
              <p className="lede" style={{ marginTop: "1.1rem" }}>
                Enginious builds kinetic structures of stacked, rotating screens. Turn this one to see how an experience is made, and what we provide at each stage.
              </p>
            </SceneHead>
            <TowerSection />
          </div>
        </section>

        {/* ---- 3. technology showroom ---- */}
        <section id="technology" className="scene home-sec" aria-labelledby="tech-h">
          <div className="container">
            <SceneHead eyebrow="Technologies" title="Step into the showroom." id="tech-h">
              <p className="lede" style={{ marginTop: "1.1rem" }}>
                Kinetic, interactive, immersive, AI and robotics. Pick an exhibit, read what it does, and add it to your project brief.
              </p>
            </SceneHead>
            <ShowroomTeaser />
          </div>
        </section>

        {/* ---- 4. project evidence ---- */}
        <section id="projects" className="scene home-sec" aria-labelledby="proj-h" style={{ paddingInline: 0 }}>
          <div className="container">
            <SceneHead eyebrow="Selected work" title="Seen on the show floor." id="proj-h" />
            <div className="proj-top proj-stats">
              <div className="stats">
                <div className="stat"><b>16</b><span>technology-led activations across nine booths in a single exhibition.</span><small>Global Health Exhibition · Riyadh · 2025</small></div>
                <div className="stat"><b>5</b><span>countries activated in one roadshow: UAE, Qatar, Oman, Bahrain and Saudi Arabia.</span><small>FIFA Arab Cup Roadshow · 2025</small></div>
              </div>
            </div>
          </div>
          <div className="container">
            <EvidenceFilm>
              <div className="film-wrap" data-trace-scope>
                <Edge variant="brackets" duration={12} />
                <FilmFacade youtubeId={filmId} poster={`https://i.ytimg.com/vi/${filmId}/maxresdefault.jpg`} title="Watch more from Enginious" />
              </div>
            </EvidenceFilm>
          </div>
          <div className="reel" tabIndex={0} aria-label="Selected projects. Scroll sideways.">
            {REEL.map((p, i) => {
              const names = p.technologies.slice(0, 3).map(techName).filter(Boolean);
              return (
                <Link key={p.slug} href={`/work/${p.slug}`} className="pr" data-v={i % 3} data-pic={pic(p) ? "" : undefined} data-media={pic(p) ? "pending" : undefined} data-home-project>
                  {pic(p) ? <><Photo id={pic(p)} sizes="(max-width: 700px) 86vw, 520px" label={false} className="pr-photo" /><span className="pr-shade" aria-hidden="true" /></> : <TechForm slug={REEL_FORM[p.slug] ?? "mark"} size={260} className="art" />}
                  <span className="meta">{placeYear(p)}</span>
                  <h3>{p.title}</h3>
                  {p.client && <span className="client">{p.client}</span>}
                  <span className="tags">{names.map((n) => <span key={n}>{n}</span>)}</span>
                  <span className="pr-go" aria-hidden="true">{p.caseStudy ? "Read the case study" : "View the project"} →</span>
                </Link>
              );
            })}
          </div>
          <div className="container"><Link href="/work" className="btn" data-home-allwork>All {c.projects.length} projects →</Link></div>
        </section>

        {/* ---- 5. global presence ---- */}
        <section id="global" className="scene home-sec" aria-labelledby="glob-h">
          <div className="container">
            <PlacesMap head={<>
              <SceneHead eyebrow="Global presence" title="Dubai headquarters. Two branches." id="glob-h" />
              <p className="lede" style={{ marginTop: "1.1rem" }}>Our teams are based in Dubai, Riyadh and Poznań. Explore where we’ve worked or choose an office to discuss your project.</p>
            </>} />
          </div>
        </section>

        {/* ---- 6. clients ---- */}
        {c.clients.length > 0 && (
        <section id="clients" className="scene home-sec home-band" aria-labelledby="cl-h">
          <div className="container">
            <SceneHead eyebrow="Clients" title="Connected through experience." id="cl-h">
              {/* "Our work together" is said only when every name shown is a confirmed direct client with published work; otherwise the neutral line. */}
              {c.clients.some((x) => x.projects.length > 0) && <p className="lede" style={{ marginTop: "1.1rem" }}>{c.clients.every((x) => x.projects.length > 0 && x.relationship === "direct") ? "Select a client to explore our work together." : "Select a name to see the published work connected with it."}</p>}
            </SceneHead>
            <ClientsField />
          </div>
        </section>
        )}

        {/* ---- 6b. testimonials (published only; fictional samples on previews with ?samples=1) ---- */}
        <Testimonials published={c.testimonials} samples={SAMPLES_ALLOWED ? sampleTestimonials() : []} />

        {/* ---- 7. people ---- */}
        <section id="people" className="scene home-sec" aria-labelledby="ppl-h">
          <div className="container">
            <SceneHead eyebrow="People" title="Meet the minds behind the experience." id="ppl-h" />
            <TeamGallery showLink depth />
          </div>
        </section>

        {/* ---- 8. close ---- */}
        <FinalCTA />
      </div>
    </>
  );
}
