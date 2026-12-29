import { defineConfig, type DefaultTheme, type HeadConfig } from "vitepress";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { CATEGORIES } from "../../src/component";
import { sayShapeLivePlugin } from "./markdown";
import { APPEARANCE_KEY } from "./appearance";
import { faqStructuredData } from "./faq";
import { linkOf, pages, writeLlmsFiles } from "./llms";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const sayShapeGrammar = JSON.parse(readFileSync(here("./sayshape.tmLanguage.json"), "utf8"));

const REPO = "https://github.com/premmannava/sayshape";
// The site is at the root of its own domain (Settings → Pages → Custom domain). To publish a copy
// under a path instead, such as <user>.github.io/sayshape/, set SITE_ORIGIN and SITE_BASE.
const BASE = process.env.SITE_BASE ?? "/";
const SITE_URL = `${process.env.SITE_ORIGIN ?? "https://sayshape.dev"}${BASE}`;
const TITLE = "SayShape";
const DESCRIPTION = "SayShape is a free, open-source generative UI library: your AI answers with charts, dashboards, forms and tables people can use, instead of text.";


/** A page's own address, written the way the sitemap writes it: an index page as its folder, any other as .html. */
const pageUrl = (relativePath: string) =>
  SITE_URL + relativePath.replace(/(^|\/)index\.md$/, "$1").replace(/\.md$/, ".html");

const STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@type": "SoftwareSourceCode",
  name: TITLE,
  alternateName: "SayShape generative UI library",
  keywords: "generative UI, open source, charts in a chatbot, AI dashboards, AI UI, LLM UI, streaming UI, MCP server, MCP Apps, React, Vue, Svelte, Angular",
  description: DESCRIPTION,
  url: SITE_URL,
  codeRepository: REPO,
  programmingLanguage: "TypeScript",
  license: "https://opensource.org/licenses/MIT",
};

/**
 * Fenced code in the site's own colors: white and greys, with one warm tone for strings. The same colors as the
 * spec view's --tk-* tokens in theme/style.css.
 */
function codeTheme(name: string, type: "light" | "dark", c: { bg: string; ink: string; strong: string; soft: string; muted: string; comment: string; str: string }) {
  const color = (scope: string[], foreground: string, fontStyle?: string) => ({ scope, settings: { foreground, ...(fontStyle ? { fontStyle } : {}) } });
  return {
    name,
    type,
    colors: { "editor.background": c.bg, "editor.foreground": c.ink },
    tokenColors: [
      color(["comment", "punctuation.definition.comment"], c.comment, "italic"),
      color(["keyword", "storage", "storage.type", "entity.name.tag"], c.strong, "bold"),
      color(["keyword.operator", "punctuation"], c.muted),
      color(["entity.name.function", "support.function", "entity.name.type", "support.type", "support.class"], c.strong),
      color(["entity.other.attribute-name", "variable.other.property", "support.type.property-name"], c.soft),
      color(["string", "punctuation.definition.string", "constant.numeric", "constant.language"], c.str),
    ],
  };
}
const codeLight = codeTheme("sayshape-light", "light", { bg: "#ffffff", ink: "#222222", strong: "#000000", soft: "#4d4d4d", muted: "#5c5c5c", comment: "#6b6b6b", str: "#a63f00" });
const codeDark = codeTheme("sayshape-dark", "dark", { bg: "#0e0e0e", ink: "#d6d6d6", strong: "#ffffff", soft: "#a8a8a8", muted: "#999999", comment: "#808080", str: "#ffb27a" });

const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

const docsSidebar: DefaultTheme.SidebarItem[] = [
  {
    text: "Getting started",
    items: [
      { text: "What SayShape is", link: "/docs/" },
      { text: "Local setup", link: "/docs/getting-started/setup" },
      { text: "Your first interface", link: "/docs/getting-started/first-interface" },
      { text: "From spec to pixels", link: "/docs/getting-started/pipeline" },
    ],
  },
  {
    text: "Language",
    items: [
      { text: "Elements and nesting", link: "/docs/language/elements" },
      { text: "State", link: "/docs/language/state" },
      { text: "Bindings", link: "/docs/language/bindings" },
      { text: "Expressions and functions", link: "/docs/language/expressions" },
      { text: "Derived values", link: "/docs/language/derived" },
      { text: "Lists and iteration", link: "/docs/language/lists" },
      { text: "Conditional visibility", link: "/docs/language/conditions" },
      { text: "Actions and navigation", link: "/docs/language/actions" },
      { text: "Slide decks", link: "/docs/language/slides" },
      { text: "Look, motion and pictures", link: "/docs/language/look-and-motion" },
      { text: "Validation and diagnostics", link: "/docs/language/diagnostics" },
    ],
  },
  {
    text: "Elements",
    items: [
      { text: "Atlas: all elements, live", link: "/docs/elements/" },
      { text: "Reference overview", link: "/docs/components/" },
      ...CATEGORIES.map((c) => ({ text: `${cap(c)} reference`, link: `/docs/components/${c}` })),
    ],
  },
  {
    text: "Integration",
    items: [
      { text: "Embedding SayShape", link: "/docs/integration/embedding" },
      { text: "Charts in a chatbot", link: "/docs/integration/charts-in-a-chatbot" },
      { text: "React", link: "/docs/integration/react" },
      { text: "Vue", link: "/docs/integration/vue" },
      { text: "Svelte", link: "/docs/integration/svelte" },
      { text: "Angular", link: "/docs/integration/angular" },
      { text: "Host data and events", link: "/docs/integration/host-data" },
      { text: "Loading, success and failure", link: "/docs/integration/states" },
      { text: "Themes", link: "/docs/integration/themes" },
      { text: "Images", link: "/docs/integration/images" },
      { text: "Connecting a model", link: "/docs/integration/model" },
      { text: "In Claude, ChatGPT, Slack and more", link: "/docs/integration/mcp" },
      { text: "The model guide", link: "/docs/integration/model-guide" },
      { text: "Streaming, validation and repair", link: "/docs/integration/streaming" },
    ],
  },
  {
    text: "Architecture",
    items: [
      { text: "How the engine works", link: "/docs/architecture/" },
      { text: "The expression boundary", link: "/docs/architecture/security" },
      { text: "Accessibility", link: "/docs/architecture/accessibility" },
      { text: "Status and limits", link: "/docs/architecture/limitations" },
    ],
  },
  {
    text: "Contributing",
    items: [
      { text: "Development", link: "/docs/contributing/" },
      { text: "Adding a component", link: "/docs/contributing/components" },
      { text: "Publishing this site", link: "/docs/contributing/website" },
    ],
  },
];

export default defineConfig({
  base: BASE as `/${string}/`,
  lang: "en-US",
  title: TITLE,
  titleTemplate: ":title · SayShape",
  description: DESCRIPTION,
  // Pages are emitted as .html files, which GitHub Pages serves for direct visits and refreshes.
  cleanUrls: false,
  // The Markdown preview's sample documents are its data, not pages.
  srcExclude: ["README.md", "**/node_modules/**", "examples/documents/**"],
  // Light unless the visitor picks dark with the switch in the menu, whatever their system prefers. VitePress reads
  // this value as it is, but its types only name "dark" here.
  appearance: { initialValue: "light" as "dark" },
  sitemap: { hostname: SITE_URL },
  head: [
    // The site opened dark for a while and saved "dark" for every visitor, chosen or not. That is cleared once, so
    // they get the light default too; a choice made with the switch after that is kept (theme/index.ts). This runs
    // after VitePress's own appearance script and before anything is drawn.
    ["script", {}, `(()=>{try{const k="${APPEARANCE_KEY}",m=k+"-light-default";if(!localStorage.getItem(m)){localStorage.setItem(m,"1");localStorage.removeItem(k+"-dark-default");localStorage.removeItem(k);document.documentElement.classList.remove("dark")}}catch{}})()`],
    ["link", { rel: "icon", type: "image/svg+xml", href: `${BASE}favicon.svg` }],
    ["meta", { name: "theme-color", content: "#fafafa" }],
    ["meta", { property: "og:type", content: "website" }],
    ["meta", { property: "og:site_name", content: TITLE }],
    // og:title, og:description and og:url are per page, from transformHead below.
    ["meta", { property: "og:image", content: `${SITE_URL}og.png` }],
    ["meta", { property: "og:image:width", content: "1200" }],
    ["meta", { property: "og:image:height", content: "630" }],
    ["meta", { name: "twitter:card", content: "summary_large_image" }],
  ],
  // A shared link previews with the page's own title, description and address, the same title and
  // description its <title> and meta description use. The 404 page has no address of its own:
  // GitHub Pages serves it at whatever
  // missing address was asked for, so it gets no og:url rather than one that points somewhere else.
  // The canonical link tells search engines which address a page goes by; the landing page also
  // describes the project as structured data (schema.org), which search results can show.
  transformHead: ({ title, description, pageData }) => [
    ["meta", { property: "og:title", content: title }],
    ["meta", { property: "og:description", content: description || DESCRIPTION }],
    ...(pageData.isNotFound
      ? []
      : ([
          ["meta", { property: "og:url", content: pageUrl(pageData.relativePath) }],
          ["link", { rel: "canonical", href: pageUrl(pageData.relativePath) }],
        ] as HeadConfig[])),
    ...(pageData.relativePath === "index.md" ? [
      ["script", { type: "application/ld+json" }, JSON.stringify(STRUCTURED_DATA)] as HeadConfig,
      ["script", { type: "application/ld+json" }, JSON.stringify(faqStructuredData)] as HeadConfig,
    ] : []),
  ],
  // Every page's title and description, gathered for llms.txt, which is written once the build is done.
  transformPageData(pageData) {
    if (!pageData.isNotFound) pages.set(linkOf(pageData.relativePath), { title: pageData.title, description: pageData.description });
  },
  buildEnd(siteConfig) {
    writeLlmsFiles(siteConfig.outDir, SITE_URL, { title: TITLE, description: DESCRIPTION, repo: REPO }, docsSidebar);
  },
  themeConfig: {
    siteTitle: "SayShape",
    nav: [
      // The live chat is linked from the home page ("Try it now"), not the nav.
      { text: "Home", link: "/", activeMatch: "^/$" },
      { text: "Examples", link: "/examples/", activeMatch: "^/examples" },
      { text: "Markdown", link: "/markdown", activeMatch: "^/markdown" },
      // Elements (the atlas and reference) and Status (limits) live in the docs sidebar.
      // Setting it up (docs/integration/mcp) is in the docs too, and linked from the home page.
      { text: "Docs", link: "/docs/", activeMatch: "^/docs/" },
    ],
    socialLinks: [{ icon: "github", link: REPO, ariaLabel: "SayShape on GitHub" }],
    sidebar: { "/docs/": docsSidebar },
    outline: { level: [2, 3] },
    editLink: { pattern: `${REPO}/edit/main/site/:path`, text: "Suggest a change to this page" },
    footer: {
      message: `Open source under the MIT License. <a href="${BASE}docs/architecture/limitations.html">Status</a> · <a href="${BASE}privacy.html">Privacy</a> · <a href="${BASE}terms.html">Terms of Service</a> · <a href="${REPO}">GitHub</a>`,
    },
  },
  markdown: {
    languages: [sayShapeGrammar],
    theme: { light: codeLight, dark: codeDark },
    config(md) {
      md.use(sayShapeLivePlugin);
    },
  },
  vite: {
    resolve: {
      alias: { "@sayshape": here("../../src") },
    },
    server: { fs: { allow: [here("../.."), here("..")] } },
    // The playground's appearance helpers live next to the development playground and are reused here.
    build: { chunkSizeWarningLimit: 900 },
  },
});
