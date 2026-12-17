import type { Metadata } from "next";
import { Suspense } from "react";
import "../experience-finder/finder.css";
import "./brief.css";
import "@/components/visual.css";
import { BriefConfigurator } from "@/components/finder/BriefConfigurator";
import { getContent } from "@/lib/content/load";
import { resolveFinder } from "@/lib/finder";
import { finderPublic } from "@/lib/finder-public";
import { buildMetadata } from "@/lib/seo/metadata";

export async function generateMetadata(): Promise<Metadata> {
  return buildMetadata({ path: "/project-brief", noindex: true, title: "Your project brief", description: "Review the technologies you selected, add what you know about your event or installation, and send one clear brief to the Enginious team." });
}

/**
 * Always available, with or without the Experience Finder: the answers offered for "what are you planning" and so on are the published
 * Finder's when there is one, otherwise the built-in list. The simple enquiry form stays at /contact.
 */
export default async function ProjectBriefPage() {
  const c = await getContent();
  const live = finderPublic(c).readiness.ready;
  return (
    <div className="xf-page">
      <div className="container">
        <p className="eyebrow">Start a project</p>
        <h1>Your project <span className="accent">brief.</span></h1>
        <p className="lede">Four short steps. Share as much or as little as you know: only your name, email and a few words about the project are needed.</p>
        <Suspense fallback={<div className="pb" aria-busy="true" />}>
          <BriefConfigurator config={c.finder ?? resolveFinder(null)} finderLive={live} />
        </Suspense>
      </div>
    </div>
  );
}
