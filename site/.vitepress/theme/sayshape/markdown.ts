/**
 * Markdown to a document for the Markdown preview page. Runs in the browser
 * only (DOMPurify needs a DOM), and is loaded by that page alone.
 *
 * A pasted file isn't trusted: markdown-it's output goes through DOMPurify,
 * which removes scripts, event handlers and unsafe addresses, before any of it
 * reaches the page.
 */
import DOMPurify from "dompurify";
import MarkdownIt from "markdown-it";
import { BLOCK_CLASS } from "./blocks";

const md = new MarkdownIt({ html: true, linkify: true });

const fence = md.renderer.rules.fence!;
md.renderer.rules.fence = (tokens, i, options, env, self) => {
  const token = tokens[i]!;
  if (token.info.trim().split(/\s+/)[0]!.toLowerCase() !== "sayshape") return fence(tokens, i, options, env, self);
  // Where the block opens in the text, so a problem inside it can name its line.
  const line = (token.map?.[0] ?? 0) + 1 + ((env as { skipped?: number }).skipped ?? 0);
  return `<div class="${BLOCK_CLASS}" data-line="${line}"><pre><code>${md.utils.escapeHtml(token.content)}</code></pre></div>\n`;
};

// GitHub's task lists: "- [x] Done" as a box that shows its state.
md.core.ruler.after("inline", "tasks", (state) => {
  state.tokens.forEach((token, i) => {
    const first = token.children?.[0];
    const box = first?.type === "text" ? /^\[([ xX])\]\s+/.exec(first.content) : null;
    if (!first || !box || state.tokens[i - 1]?.type !== "paragraph_open" || state.tokens[i - 2]?.type !== "list_item_open") return;
    first.content = first.content.slice(box[0].length);
    const input = new state.Token("html_inline", "", 0);
    input.content = `<input type="checkbox" disabled${box[1] === " " ? "" : " checked"}> `;
    token.children!.unshift(input);
    state.tokens[i - 2]!.attrJoin("class", "task");
  });
});

/** A heading's address on GitHub, so a document's own table of contents works. */
const slug = (text: string) => text.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-");

export function renderMarkdown(source: string): DocumentFragment {
  // Settings some tools keep at the top of a file, between --- lines, aren't part of the document.
  const body = source.replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, "");
  const skipped = source.slice(0, source.length - body.length).split(/\r\n?|\n/).length - 1;
  const doc: DocumentFragment | null = DOMPurify.sanitize(md.render(body, { skipped }), {
    RETURN_DOM_FRAGMENT: true,
    // Ids and styles could reach the page around the document; forms have nowhere to go.
    FORBID_ATTR: ["id", "name", "style"],
    FORBID_TAGS: ["style", "form", "button", "select", "textarea"],
  });
  if (!doc) return document.createDocumentFragment();
  for (const a of doc.querySelectorAll("a[href]")) {
    if (a.getAttribute("href")!.startsWith("#")) continue;
    a.setAttribute("target", "_blank");
    a.setAttribute("rel", "noopener noreferrer");
  }
  for (const h of doc.querySelectorAll<HTMLElement>("h1, h2, h3, h4, h5, h6")) h.dataset.slug = slug(h.textContent ?? "");
  return doc;
}
