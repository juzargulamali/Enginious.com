import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import "./finder.css";
import "@/components/visual.css";
import { ExperienceFinder } from "@/components/finder/ExperienceFinder";
import { JsonLd } from "@/components/JsonLd";
import { PROJECT_TYPE_OPTS } from "@/lib/cms/schema";
import { getContent } from "@/lib/content/load";
import { demoFor } from "@/lib/demos";
import { finderPublic } from "@/lib/finder-public";
import { breadcrumbLd } from "@/lib/seo/jsonld";
import { buildMetadata } from "@/lib/seo/metadata";

export async function generateMetadata(): Promise<Metadata> {
  return buildMetadata({ path: "/experience-finder", title: "Experience Finder", description: "Answer a few optional questions about your event, space and goals and see which Enginious technologies are recorded as a fit, and why." });
}

/**
 * Public only when the Finder record is published, switched on, and enough published technologies carry suitability information
 * (lib/finder.ts finderReadiness). Otherwise the page does not exist: no half-working finder is ever shown.
 */
const visible = (xs: { label: string; hidden?: boolean }[]) => xs.filter((x) => !x.hidden).map((x) => x.label).join(", ") + ".";

export default async function ExperienceFinderPage() {
  const c = await getContent();
  const { readiness, catalogue } = finderPublic(c);
  if (!readiness.ready || !c.finder) notFound();
  const labels = {
    categories: Object.fromEntries(c.techCategories.map((x) => [x.key, x.label])),
    tags: Object.fromEntries(c.techTags.map((x) => [x.key, x.label])),
    projectTypes: Object.fromEntries(PROJECT_TYPE_OPTS.map((o) => [o.value, o.label])),
  };
  const demos = c.technologies.filter((t) => demoFor(t)).map((t) => t.slug);
  return (
    <div className="xf-page">
      <JsonLd data={breadcrumbLd([{ name: "Home", path: "/" }, { name: "Technologies", path: "/technologies" }, { name: "Experience Finder", path: "/experience-finder" }])} />
      <div className="container">
        <p className="eyebrow"><Link href="/technologies">Technologies</Link> / Experience Finder</p>
        <h1>Find the experience that fits <span className="accent">your project.</span></h1>
        <p className="lede">{c.finder.intro ?? "A few optional questions. We show which technologies are recorded as a fit and exactly why. No contact details needed."}</p>
        {/* Until the interactive questions load (and for readers without scripts) the same questions and CMS-managed answers are plain text. */}
        <Suspense fallback={
          <div className="xf" aria-busy="true" data-finder-fallback>
            <ol className="xf-plain">
              <li><b>What are you planning?</b> {visible(c.finder.events)}</li>
              <li><b>What do you want to achieve?</b> {visible(c.finder.objectives)}</li>
              <li><b>How much space do you have?</b> Small ({c.finder.spaces.small}), medium ({c.finder.spaces.medium}), large ({c.finder.spaces.large}), or your own dimensions.</li>
              <li><b>What kind of experience?</b> {visible(c.finder.preferences)}</li>
              <li><b>Where and when?</b> So the right team can help.</li>
            </ol>
            <p className="muted">Every question is optional. Prefer to talk it through? <Link href="/contact">Contact the team</Link> or <Link href="/technologies">browse all technologies</Link>.</p>
          </div>
        }>
          <ExperienceFinder config={c.finder} catalogue={catalogue} labels={labels} demos={demos} />
        </Suspense>
      </div>
    </div>
  );
}
