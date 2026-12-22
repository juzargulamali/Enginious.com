// Finding 17: three different questions about the Experience Finder and Inside the Build, answered separately so a draft preview is never mistaken for a public page.
//   1. What does the preview use?        (working copies: a simulation)
//   2. Is there a public configuration?  (none / draft only / published, with or without unpublished edits)
//   3. Is the public switch on?          (and the other things the public site needs)
// The effective answer is "visitors can open it right now" and is decided only by the published copy.
import { finderReadiness, type FinderConfig, type FinderTech } from "../finder.ts";

export type ConfigState = "none" | "draft-only" | "published" | "published-edited";
export interface FeatureView {
  feature: "finder" | "build";
  config: ConfigState;
  configLabel: string;
  /** "on" / "off" are the published switch; "none" = there is no published configuration, so the switch has no effect yet. */
  switch: "on" | "off" | "none";
  switchLabel: string;
  effective: boolean;
  effectiveLabel: string;
  reasons: string[];
  previewUses: string;
}
const CONFIG_LABEL: Record<ConfigState, string> = {
  none: "No configuration saved yet",
  "draft-only": "Saved as a draft, never published",
  published: "Published",
  "published-edited": "Published, with newer unpublished edits (visitors see the published version)",
};
const configOf = (rec: { status: string; version: number; publishedVersion: number | null } | null): ConfigState => !rec ? "none" : rec.status === "published" && rec.publishedVersion !== null ? (rec.publishedVersion === rec.version ? "published" : "published-edited") : "draft-only";

export function finderView(input: { record: { status: string; version: number; publishedVersion: number | null } | null; live: FinderConfig | null; liveTechs: readonly FinderTech[]; workTechs: readonly FinderTech[] }): FeatureView {
  const config = configOf(input.record);
  const published = config === "published" || config === "published-edited";
  const readiness = finderReadiness(input.live, input.liveTechs, published);
  const sw = !published || !input.live ? "none" : input.live.enabled ? "on" : "off";
  return {
    feature: "finder", config, configLabel: CONFIG_LABEL[config], switch: sw,
    switchLabel: sw === "none" ? "Not applicable: nothing is published, so the switch has no effect yet" : sw === "on" ? "On (\"Show the Experience Finder\" is ticked in the published version)" : "Off (not ticked in the published version)",
    effective: readiness.ready, effectiveLabel: readiness.ready ? "Visitors can use /experience-finder now" : "Visitors cannot use it",
    reasons: readiness.ready ? [] : readiness.blockers,
    previewUses: `The preview runs on the saved working copies (${input.workTechs.length} technologies, including unpublished ones). It is a simulation: it does not show what visitors have.`,
  };
}

export function buildView(input: { siteDraftOn: boolean; siteLive: { enabled: boolean } | null; stagesPublished: number; stagesTotal: number; stagesDraftOnly: number }): FeatureView {
  const config: ConfigState = input.siteLive ? "published" : input.stagesTotal > 0 || input.siteDraftOn ? "draft-only" : "none";
  const sw = !input.siteLive ? "none" : input.siteLive.enabled ? "on" : "off";
  const reasons: string[] = [];
  if (sw === "none") reasons.push("Site settings has not been published, so the page is not on the public site.");
  else if (sw === "off") reasons.push("\"Show Inside the Build\" is not ticked in the published Site settings.");
  if (input.stagesPublished < 2) reasons.push(`Only ${input.stagesPublished} stage${input.stagesPublished === 1 ? " is" : "s are"} published with a summary; at least two are needed.`);
  const effective = sw === "on" && input.stagesPublished >= 2;
  return {
    feature: "build", config,
    configLabel: config === "published" ? `Site settings published; ${input.stagesPublished} of ${input.stagesTotal} stages published` : config === "draft-only" ? `Nothing published yet (${input.stagesTotal} stage${input.stagesTotal === 1 ? "" : "s"} saved as drafts${input.siteDraftOn ? ", switch ticked in the draft Site settings only" : ""})` : CONFIG_LABEL.none,
    switch: sw, switchLabel: sw === "none" ? "Not applicable: Site settings is not published" : sw === "on" ? "On in the published Site settings" : "Off in the published Site settings",
    effective, effectiveLabel: effective ? "Visitors can open /inside-the-build now" : "Visitors cannot open it", reasons: effective ? [] : reasons,
    previewUses: "Previewing a stage shows its saved working copy. It is a simulation of the page, not the public page.",
  };
}
