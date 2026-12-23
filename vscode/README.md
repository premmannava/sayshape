# SayShape for Markdown

Write a `sayshape` block in any Markdown file, open the preview, and it's a working interface: a chart, a calculator, a form, a board. [Try it in your browser](https://sayshape.dev/markdown.html) first, with nothing to install.

![A Markdown file open in VS Code, with its preview beside it. In the preview, the sayshape blocks are a trip cost calculator with sliders, a bar chart and a board of jobs.](https://raw.githubusercontent.com/premmannava/sayshape/main/docs/images/vscode-markdown.png)

The file stays plain text. Anything that doesn't know SayShape shows the block as text.

````
```sayshape
state days=3 hikers=2
stat label="Meals to pack" value={days * hikers * 3}
slider "Days: {days}" bind=days min=1 max=14
```
````

## Use it

1. Open a `.md` file.
2. Open the preview: Cmd+Shift+V on a Mac, Ctrl+Shift+V elsewhere.

Type `sayshape` in a Markdown file to insert a starter block, if your editor offers suggestions in Markdown.

## Let your AI write the blocks

The extension comes with a skill: a short guide that tells an AI tool when a `sayshape` block helps and how to write one.

- **GitHub Copilot** can use it as soon as the extension is installed.
- **Claude Code, Codex, Cursor and others** need it in their own folder. Open the Command Palette and run **SayShape: Teach AI Tools to Write SayShape Blocks**, tick the tools you use, and press OK. Untick one to remove it.

Then start a new chat and ask for a plan, a budget or a comparison as a Markdown file.

The skill is copied to `~/.claude/skills` or `~/.agents/skills`, and only when you choose to. After updating the extension, run the command again to update it.

## Good to know

- Blocks can't run code, and nothing in them is sent anywhere.
- What people change in the preview isn't saved to the file. Closing the preview starts it fresh.
- If a line has a mistake, the rest still draws and the problem is listed underneath.

MIT licensed. [sayshape.dev](https://sayshape.dev/)
