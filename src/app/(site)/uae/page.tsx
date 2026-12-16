import type { Metadata } from "next";
import { RegionPage } from "@/components/RegionPage";
import { getContent } from "@/lib/content/load";
import { buildMetadata } from "@/lib/seo/metadata";
import { JsonLd } from "@/components/JsonLd";
import { regionPageLd } from "@/lib/seo/jsonld";

export async function generateMetadata(): Promise<Metadata> {
  // Description: Page search settings, else the office's short answer from the CMS, else the built-in text.
  const answer = (await getContent()).shortAnswers.region.uae;
  return buildMetadata({ path: "/uae", pageKey: "uae", title: "UAE", description: answer ?? "Enginious in the UAE: global headquarters in Dubai. Experiential technology, services and delivered projects across Dubai, Abu Dhabi and the UAE." });
}

export default async function Page() {
  const content = await getContent();
  return (
    <>
      <JsonLd data={regionPageLd(content, "uae")} />
      <RegionPage regionKey="uae" content={content} />
    </>
  );
}
