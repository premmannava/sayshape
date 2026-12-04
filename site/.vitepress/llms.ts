// llms.txt (https://llmstxt.org) for the built site: an index of its pages for language models,
// plus llms-full.txt, the full model guide, which is everything a model needs to write SayShape.
// Both are built from the pages' own titles and descriptions and from the component definitions,
// so they never need editing by hand.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { DefaultTheme } from "vitepress";
import { coreComponents } from "../../src/components";
import { languageGuide } from "../../src/prompt";
import { Registry } from "../../src/registry";

export interface PageInfo {
  title: string;
  description: string;
}

/** Pages seen while building, keyed by their link ("/docs/", "/chat"), as the sidebar writes them. */
export const pages = new Map<string, PageInfo>();

export function linkOf(relativePath: string): string {
  return "/" + relativePath.replace(/(^|\/)index\.md$/, "$1").replace(/\.md$/, "");
}

export function writeLlmsFiles(outDir: string, siteUrl: string, intro: { title: string; description: string; repo: string }, sidebar: DefaultTheme.SidebarItem[]): void {
  // The built site emits .html files, so links point at those (an index page as its folder).
  const url = (link: string) => siteUrl + link.slice(1).replace(/^(.+[^/])$/, "$1.html");
  const entry = (link: string, text?: string) => {
    const page = pages.get(link);
    if (!page) return null;
    return `- [${text ?? page.title}](${url(link)})${page.description ? `: ${page.description}` : ""}`;
  };
  const section = (heading: string, lines: (string | null)[]) => {
    const kept = lines.filter((l): l is string => l !== null);
    return kept.length ? [`## ${heading}`, "", ...kept, ""] : [];
  };

  const docs = sidebar.flatMap((group) =>
    section(group.text ?? "Docs", (group.items ?? []).map((item) => (item.link ? entry(item.link, item.text) : null))),
  );
  const elements = [...pages.keys()].filter((l) => /^\/docs\/elements\/.+/.test(l)).sort();

  const index = [
    `# ${intro.title}`,
    "",
    `> ${intro.description}`,
    "",
    "SayShape is a line-based UI language that models write (one element per line, indentation for nesting, no code, colors or pixel sizes) and an engine that draws it on a single canvas as the model streams it. It is meant for generative UI: interfaces a model makes at runtime, in answer to a person.",
    "",
    `- [The full language guide, for writing SayShape](${siteUrl}llms-full.txt): the same guide the engine gives a model as its system prompt, generated from the component definitions.`,
    `- [Source code](${intro.repo})`,
    "",
    ...section("Site", ["/", "/chat", "/playground", "/examples/"].map((l) => entry(l))),
    ...docs,
    ...section("Optional", elements.map((l) => entry(l))),
  ];
  writeFileSync(join(outDir, "llms.txt"), index.join("\n"));
  writeFileSync(join(outDir, "llms-full.txt"), languageGuide(new Registry([...coreComponents])));
}
