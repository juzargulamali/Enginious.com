import type { Metadata } from "next";
import { RegionPage } from "@/components/RegionPage";
import { getContent } from "@/lib/content/load";
import { buildMetadata } from "@/lib/seo/metadata";
import { JsonLd } from "@/components/JsonLd";
import { regionPageLd } from "@/lib/seo/jsonld";

export async function generateMetadata(): Promise<Metadata> {
  // Description: Page search settings, else the office's short answer from the CMS, else the built-in text.
  const answer = (await getContent()).shortAnswers.region.europe;
  return buildMetadata({ path: "/europe", pageKey: "europe", title: "Europe", description: answer ?? "Enginious in Europe: our Poznań, Poland branch connecting European projects with global creative and engineering capabilities." });
}

export default async function Page() {
  const content = await getContent();
  return (
    <>
      <JsonLd data={regionPageLd(content, "europe")} />
      <RegionPage regionKey="europe" content={content} />
    </>
  );
}
