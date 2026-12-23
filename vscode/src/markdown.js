// Runs in VS Code: marks ```sayshape blocks so the preview script can find them.
// The block's text stays in the page, so it still reads as text if the script doesn't run.

function sayshapeBlocks(md) {
  const fence = md.renderer.rules.fence;
  md.renderer.rules.fence = (tokens, i, options, env, self) => {
    const token = tokens[i];
    if (token.info.trim().split(/\s+/)[0].toLowerCase() !== "sayshape") {
      return fence ? fence(tokens, i, options, env, self) : self.renderToken(tokens, i, options);
    }
    token.attrJoin("class", "sayshape-block");
    return `<div${self.renderAttrs(token)}><pre class="sayshape-source"><code>${md.utils.escapeHtml(token.content)}</code></pre></div>\n`;
  };
  return md;
}

exports.extendMarkdownIt = (md) => md.use(sayshapeBlocks);
