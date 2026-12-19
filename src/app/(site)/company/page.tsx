import type { Metadata } from "next";
import Link from "next/link";
import "./company.css";
import "@/components/neon/neon.css";
import { Photo } from "@/components/Photo";
import { Edge } from "@/components/neon/Edge";
import { NeonController } from "@/components/neon/NeonController";
import { SceneHead } from "@/components/neon/SceneHead";
import { Spine } from "@/components/neon/Spine";
import { TechForm } from "@/components/TechForm";
import { getContent } from "@/lib/content/load";
import { buildMetadata } from "@/lib/seo/metadata";
import { JsonLd } from "@/components/JsonLd";
import { breadcrumbLd } from "@/lib/seo/jsonld";

export async function generateMetadata(): Promise<Metadata> {
  return buildMetadata({ path: "/company", pageKey: "company", title: "Company", description: "How Enginious works: creative strategy, content, software, hardware, engineering, installation and support in one team, headquartered in Dubai with branches in Saudi Arabia and Poland." });
}

// DRAFT wording for approval (see docs/content-todo.md). Based on the company profile's mission and vision.
const MISSION = "To help organisations captivate their audiences with experiential technology that is engineered, built and supported by one team.";
const VISION = "To lead the way in innovative, immersive experiences: pioneering customisable technology for events, automation and robotics around the world.";

// Seven connected stages. Short on purpose: the visual carries the sequence.
const LIFE: [string, string, string][] = [
  ["Strategy", "The idea and the audience.", "touch-and-throw"],
  ["Creative & content", "2D and 3D storytelling.", "holofan"],
  ["Software", "Interactive applications.", "ar-vr"],
  ["Hardware & engineering", "Mechatronics and product design.", "robotic-arm"],
  ["Integration & testing", "Joined and tested as one system.", "tri-helix"],
  ["Installation", "On the show floor, on schedule.", "kinetic-wall-ceiling"],
  ["Support", "Operation and maintenance.", "circular-dial"],
];

const CAPS = [
  ["touch-and-throw", "Experience strategy & creative development", "Concepts, storyboards and the idea behind the experience."],
  ["kinetic-wall-ceiling", "Events, exhibitions & brand activations", "Technology and content for stands, roadshows and brand moments."],
  ["immersive-room", "Experience centres & permanent installations", "Immersive spaces from centres to studios and offices."],
  ["ar-vr", "Interactive software & applications", "Unity and Unreal applications, AR and VR experiences."],
  ["holofan", "Digital content creation", "2D and 3D content for every display."],
  ["robotic-arm", "Engineering & bespoke technology", "Mechatronics, product design and custom development."],
  ["tri-helix", "Hardware / software integration", "Kinetic, interactive and immersive systems working as one."],
  ["circular-dial", "Installation, operation & support", "On-site delivery, maintenance contracts and after-sales support."],
];

// One drawing per step, in order. Ten distinct drawings, so a process of up to ten steps never repeats one; a longer list starts again.
const LIFE_FORMS = ["touch-and-throw", "holofan", "ar-vr", "robotic-arm", "tri-helix", "kinetic-wall-ceiling", "circular-dial", "ai-assistant", "interactive-wall", "sliding-screen"];
const DEFAULT_STORY = "Enginious is a tribe of engineers, creative artists and designers who push the boundaries of technology to captivate audiences, elevate brands and deliver transformative experiences.\n\nWe work with brands, agencies, corporate marketing teams, government organisations and teams developing permanent experience spaces, from kinetic displays and interactive installations to immersive environments, AI activations, AR and VR, and bespoke applications.\n\nOur global headquarters is in Dubai, with a branch in Saudi Arabia and a branch in Poland serving Europe.";

// The supplied exploded-table render: where each live label points, in percent of the full uncropped image (design-assets/hero-kit/anchors.json).
const PINS = [
  { k: "content", label: "Interactive content", x: 83, y: 15 },
  { k: "display", label: "Touch display", x: 85, y: 25 },
  { k: "sensors", label: "Sensors & control", x: 83, y: 34 },
  { k: "structure", label: "Structure", x: 85, y: 57 },
];
const IW = 1448, IH = 1086, GUT = 1.3333, ELBOW: [number, number] = [56, -30], LABEL_X = 1.03;

export default async function CompanyPage() {
  const c = await getContent();
  const LEADS = c.people.filter((p) => p.dept === "leadership");
  const LEADERS = c.leaders;
  const REGIONS = c.regions;
  const story = (c.company.story?.body || DEFAULT_STORY).split(/\n\s*\n/).filter(Boolean);
  const mission = c.company.mission?.body || MISSION;
  const vision = c.company.vision?.body || VISION;
  const storyPhoto = c.company.story?.photo && c.images[c.company.story.photo] ? c.company.story.photo : undefined; // approved media only; without it the story runs full width
  const milestones = c.company.story?.steps ?? []; // only what the CMS records; nothing is invented
  const steps = c.company.process?.steps ?? []; // exactly the CMS list: its order, headings and descriptions, never merged or deduplicated here
  const life: [string, string, string][] = steps.length ? steps.map((s, i) => [s.title, s.body ?? "", LIFE_FORMS[i % LIFE_FORMS.length]]) : LIFE;
  return (
    <>
      <JsonLd data={breadcrumbLd([{ name: "Home", path: "/" }, { name: "Company", path: "/company" }])} />
      <NeonController />
      <section className="co-hero" aria-labelledby="co-h">
        <div className="container co-hero-grid">
          <div className="co-hero-copy">
            <p className="eyebrow">Company</p>
            <h1 id="co-h">One team, from first idea to <span className="accent">last day on site.</span></h1>
            <p className="lede">
              Enginious brings creative thinking, engineering, software, hardware and content together to deliver experiential technology for events, exhibitions, brand activations, experience centres and permanent installations.
            </p>
            <div className="co-hero-cta">
              <Link href="/contact" className="btn btn-primary">Start a project →</Link>
              <Link href="/company/team" className="btn">Meet the team</Link>
            </div>
          </div>
          <figure className="cx-art" data-hero-art="company">
            <div className="cx-wrap">
              <div className="cx-img">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/hero/company-1448.webp" srcSet="/hero/company-640.webp 640w, /hero/company-1080.webp 1080w, /hero/company-1448.webp 1448w" sizes="(max-width: 900px) 100vw, 46vw" width={IW} height={IH} alt="Concept render of an exploded interactive table: a layer of interactive content on upper glass, a touch display panel below it, a bronze rail of sensors above the exposed computer, and the metal frame and legs." fetchPriority="high" decoding="async" />
                {PINS.map((q, i) => <span key={q.k} className="cx-dot" data-warm={q.k === "sensors" || undefined} aria-hidden="true" style={{ left: `${q.x}%`, top: `${q.y}%` }}>{i + 1}</span>)}
              </div>
              <svg className="cx-leaders" viewBox={`0 0 ${(IW * GUT).toFixed(0)} ${IH}`} aria-hidden="true" focusable="false">
                {PINS.map((q) => {
                  const ax = (q.x / 100) * IW, ay = (q.y / 100) * IH, lx = IW * LABEL_X;
                  return (
                    <g key={q.k} data-warm={q.k === "sensors" || undefined}>
                      <path d={`M${ax.toFixed(1)} ${ay.toFixed(1)}l${ELBOW[0]} ${ELBOW[1]}H${lx.toFixed(1)}`} pathLength={1} vectorEffect="non-scaling-stroke" />
                      <circle cx={ax.toFixed(1)} cy={ay.toFixed(1)} r={7} />
                    </g>
                  );
                })}
              </svg>
              <ol className="cx-labels" aria-label="What the picture shows">
                {PINS.map((q, i) => (
                  <li key={q.k} data-pin={q.k} data-warm={q.k === "sensors" || undefined} style={{ ["--lx" as string]: `${LABEL_X * 100}%`, ["--ly" as string]: `${((q.y / 100) * IH + ELBOW[1]) / IH * 100}%` }}>
                    <i aria-hidden="true">{i + 1}</i><span>{q.label}</span>
                  </li>
                ))}
              </ol>
            </div>
          </figure>
        </div>
      </section>

      <div className="scenes" style={{ position: "relative" }}>
        <Spine />

        <section className="scene" aria-labelledby="story-h">
          <div className="container">
            <SceneHead eyebrow="Our story" title={c.company.story?.title ?? "Where innovators meet artisans."} id="story-h" />
            <div className="co-tale" data-photo={storyPhoto ? "" : undefined}>
              <div className="co-story">
                {story.map((t) => <p key={t}>{t}</p>)}
                {milestones.length > 0 && (
                  <ol className="co-tl" aria-label="Milestones">
                    {milestones.map((m, i) => <li key={`${m.title}-${i}`}><b>{m.title}</b>{m.body && <span>{m.body}</span>}</li>)}
                  </ol>
                )}
              </div>
              {storyPhoto && <figure className="co-photo" data-media="pending"><Photo id={storyPhoto} sizes="(max-width: 900px) 100vw, 52vw" /></figure>}
            </div>
            <div className="co-mv2" aria-label="Mission and vision">
              <article className="co-mv2-a" data-motif="precision">
                <svg viewBox="0 0 120 80" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" strokeWidth="1"><circle cx="60" cy="40" r="28" /><circle cx="60" cy="40" r="17" /><circle cx="60" cy="40" r="2.4" fill="currentColor" stroke="none" /><path d="M60 4V76M16 40H104" /><path d="M10 74H110" strokeDasharray="1 5" /></g></svg>
                <p className="eyebrow">Mission</p><p>{mission}</p>
              </article>
              <article className="co-mv2-b" data-motif="future">
                <svg viewBox="0 0 120 80" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" strokeWidth="1"><path d="M8 66Q34 8 60 38T112 14" /><path d="M8 66Q50 70 112 14" opacity=".55" /></g><g fill="currentColor"><circle cx="8" cy="66" r="2.6" /><circle cx="60" cy="38" r="2.6" /><circle cx="112" cy="14" r="2.6" /></g></svg>
                <p className="eyebrow">Vision</p><p>{vision}</p>
              </article>
            </div>
          </div>
        </section>

        <section className="scene" aria-labelledby="how-h">
          <div className="container co-how">
            <SceneHead eyebrow="How Enginious works" title="Creative, content, software, hardware and delivery: connected." id="how-h">
              <p className="lede" style={{ marginTop: "1.1rem" }}>One team, one sequence: developed together, tested together, then installed and supported by the people who made it.</p>
            </SceneHead>
            {/* The number of steps is whatever the CMS holds. --n drives the single row and the travelling light; --half is the column count of
                the balanced two-row layout; data-size picks the width at which a single row is still readable (company.css).
                Keys are positional: two steps may share a heading. */}
            <ol className="co-life" data-neon data-size={life.length <= 5 ? "s" : life.length <= 8 ? "m" : "l"} style={{ listStyle: "none", padding: 0, ["--n" as string]: life.length, ["--half" as string]: Math.ceil(life.length / 2) }}>
              {life.map(([t, b, f], i) => {
                const half = Math.ceil(life.length / 2), last = life.length - 1;
                return (
                <li key={`${i}-${t}`} className="co-step" style={{ ["--i" as string]: i }} data-first={i === 0 || undefined} data-last={i === last || undefined} data-half-first={i % half === 0 || undefined} data-half-last={i % half === half - 1 || i === last || undefined}>
                  <span className="co-track" aria-hidden="true"><em /></span>
                  <span className="ico"><TechForm slug={f} size={64} /></span>
                  <span className="n">{String(i + 1).padStart(2, "0")}</span>
                  <h3>{t}</h3>
                  <p>{b}</p>
                </li>
                );
              })}
            </ol>
            {c.build.live && <div style={{ marginTop: 28 }}><Link href="/inside-the-build" className="btn" data-build-entry="company">Go inside the build →</Link></div>}
          </div>
        </section>

        <section className="scene" aria-labelledby="cap-h2">
          <div className="container">
            <SceneHead eyebrow="Capabilities" title="What you can commission." id="cap-h2" />
            <ul className="co-cap">
              {CAPS.map(([f, t, b]) => (<li key={t}><TechForm slug={f} size={64} /><span><b>{t}</b>{b}</span></li>))}
            </ul>
            <div style={{ marginTop: 28 }}><Link href="/technologies" className="btn">Explore technologies →</Link></div>
          </div>
        </section>

        <section className="scene" aria-labelledby="lead-h">
          <div className="container">
            <SceneHead eyebrow="Leadership" title="Two perspectives. One direction." id="lead-h" />
            <div className="co-lead">
              {LEADS.map((p) => {
                const photo = LEADERS[p.id]?.photo;
                return (
                  <Link key={p.id} href="/company/team">
                    <Edge variant="left" duration={12} />
                    <span className="av">{photo && c.images[photo] ? <Photo id={photo} sizes="110px" label={false} /> : p.name.split(" ").map((w) => w[0]).join("")}</span>
                    <span><b>{p.name}</b><span>{p.role}</span></span>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>

        <section className="scene" aria-labelledby="ops-h">
          <div className="container">
            <SceneHead eyebrow="Global operations" title="Dubai headquarters. Two branches." id="ops-h" />
            <div className="co-regions">
              {Object.values(REGIONS).map((r) => (
                <Link key={r.key} href={r.href}><Edge variant={r.key === "uae" ? "perimeter" : r.key === "ksa" ? "top" : "left"} duration={13} /><b>{r.name}</b><span>{r.key === "uae" ? "Global Headquarters" : r.key === "ksa" ? "Saudi Arabia Branch" : "Branch serving Europe"}</span><em>Explore →</em></Link>
              ))}
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
