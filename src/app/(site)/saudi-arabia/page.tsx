import type { Metadata } from "next";
import { RegionPage } from "@/components/RegionPage";
import { getContent } from "@/lib/content/load";
import { buildMetadata } from "@/lib/seo/metadata";
import { JsonLd } from "@/components/JsonLd";
import { regionPageLd } from "@/lib/seo/jsonld";

export async function generateMetadata(): Promise<Metadata> {
  // Description: Page search settings, else the office's short answer from the CMS, else the built-in text.
  const answer = (await getContent()).shortAnswers.region.ksa;
  return buildMetadata({ path: "/saudi-arabia", pageKey: "saudi-arabia", title: "Saudi Arabia", description: answer ?? "Enginious in Saudi Arabia: our Riyadh branch, working with Dubai on experiential technology projects across the Kingdom." });
}

export default async function Page() {
  const content = await getContent();
  return (
    <>
      <JsonLd data={regionPageLd(content, "ksa")} />
      <RegionPage regionKey="ksa" content={content} />
    </>
  );
}
