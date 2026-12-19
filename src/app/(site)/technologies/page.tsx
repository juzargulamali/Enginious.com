import type { Metadata } from "next";
import Link from "next/link";
import { getContent } from "@/lib/content/load";
import { finderPublic } from "@/lib/finder-public";
import { JsonLd } from "@/components/JsonLd";
import { Showroom } from "@/components/Showroom";
import { breadcrumbLd } from "@/lib/seo/jsonld";
import { buildMetadata } from "@/lib/seo/metadata";

export async function generateMetadata(): Promise<Metadata> {
  return buildMetadata({ path: "/technologies", pageKey: "technologies", title: "Technologies", description: "Explore Enginious technologies: kinetic displays, interactive installations, immersive environments, AI activations and robotics." });
}

export default async function TechnologiesPage() {
  const finderOn = finderPublic(await getContent()).readiness.ready;
  return (
    <div className="container section" style={{ paddingTop: "clamp(32px, 5vw, 64px)" }}>
      <JsonLd data={breadcrumbLd([{ name: "Home", path: "/" }, { name: "Technologies", path: "/technologies" }])} />
      <p className="eyebrow">Technologies · Digital showroom</p>
      <h1 style={{ marginTop: 12, maxWidth: "calc(14 * var(--ch-h1))" }}>
        Enter the world of <span className="accent">Enginious.</span>
      </h1>
      <p className="lede" style={{ margin: "1.25rem 0 2rem" }}>
        Explore the technologies that turn ideas into experiences. Pick a category, focus on an exhibit and add what
        you like to your project brief.
      </p>
      {finderOn && <p style={{ margin: "-0.6rem 0 2rem" }}><Link href="/experience-finder" className="btn" data-finder-entry="technologies">Not sure where to start? Find the right technology →</Link></p>}
      <Showroom />
    </div>
  );
}
