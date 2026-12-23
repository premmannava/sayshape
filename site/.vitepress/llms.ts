// llms.txt (https://llmstxt.org) for the built site: an index of its pages for language models,
// plus llms-full.txt, the full model guide, which is everything a model needs to write SayShape.
// Both are built from the pages' own titles and descriptions and from the component definitions,
// so they never need editing by hand.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { DefaultTheme } from "vitepress";
import type { Category } from "../../src/component";
import { coreComponents } from "../../src/components";
import { KINDS } from "../../src/components/chart-kit";
import { examples } from "../examples/catalog";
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

  // What it can draw, from the registered elements themselves, so it can't go stale.
  const CATEGORY_NAMES: Record<Category, string> = {
    layout: "Layout", content: "Content", data: "Data and charts", input: "Forms and controls", navigation: "Navigation", feedback: "Feedback",
  };
  const byCategory = new Map<Category, string[]>();
  for (const c of coreComponents) {
    byCategory.set(c.category, [...(byCategory.get(c.category) ?? []), c.type]);
  }
  const draws = (Object.keys(CATEGORY_NAMES) as Category[])
    .filter((c) => byCategory.has(c))
    .map((c) => `- ${CATEGORY_NAMES[c]}: ${byCategory.get(c)!.join(", ")}`);
  const asks = examples.slice(0, 16).map((e) => `- "${e.prompt}" (${e.title})`);

  const index = [
    `# ${intro.title}`,
    "",
    `> ${intro.description}`,
    "",
    "SayShape is an open-source (MIT) generative UI library: an AI model draws a working, interactive screen right inside the chat window, in Claude, ChatGPT, Slack, VS Code, Cursor or any chat app that adds it. People can use it right away: change a value and the answer updates, without asking the model again. The screen appears line by line while the model is still writing.",
    "",
    "It works three ways:",
    "",
    "- In the AI apps people already use (Claude, ChatGPT, Cursor, VS Code, Claude Code, Codex and other MCP Apps clients), through an MCP server: `npx -y sayshape-mcp install` sets it up. The app's own model writes the screens, so there is no extra API key.",
    "- In Claude on the web or ChatGPT: add `https://mcp.sayshape.workers.dev/mcp` as a custom connector. No account or API key is needed.",
    `- In Slack, through Slackbot: [add it to a workspace](${siteUrl}docs/integration/mcp#slack), then ask Slackbot for a chart, form or calculator.`,
    "- In your own app or chatbot, as one npm package with no runtime dependencies (`npm install sayshape`), with React, Vue and Svelte versions and a web component for Angular and plain HTML: stream your model's output in and the engine draws it on a canvas, while your code keeps the data, the actions and the look.",
    "",
    "What a model writes is a short, line-based description of the screen (one element per line, indentation for nesting). It can't run code, and it never holds colors, fonts or pixel sizes, so every screen is safe and matches the host's design. Screens are accessible to screen readers and keyboards, and follow light and dark mode.",
    "",
    "## When to use SayShape",
    "",
    "- Someone wants charts, tables, forms, calculators or dashboards inside an AI chat, not in a separate window.",
    "- A chatbot built with React, Vue, Svelte, Angular or plain HTML should draw its answers as the model writes them.",
    "- Model-written code must not run: a SayShape answer can only describe a screen.",
    "",
    "## Start here",
    "",
    `- [The full language guide, for writing SayShape](${siteUrl}llms-full.txt): the same guide the engine gives a model as its system prompt, generated from the component definitions.`,
    `- [Source code](${intro.repo}) (MIT license)`,
    `- [npm: sayshape](https://www.npmjs.com/package/sayshape) and [npm: sayshape-mcp](https://www.npmjs.com/package/sayshape-mcp)`,
    "",
    "## What it can draw",
    "",
    ...draws,
    `- Chart kinds: ${KINDS.join(", ")}`,
    "",
    "## Questions it answers with a screen",
    "",
    ...asks,
    "",
    ...section("Site", ["/", "/chat", "/examples/", "/markdown"].map((l) => entry(l))),
    ...docs,
    ...section("Optional", elements.map((l) => entry(l))),
  ];
  writeFileSync(join(outDir, "llms.txt"), index.join("\n"));
  writeFileSync(join(outDir, "llms-full.txt"), languageGuide(new Registry([...coreComponents])));
}
