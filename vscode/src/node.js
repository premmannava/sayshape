// The desktop entry: blocks in the preview, plus teaching AI tools to write them.
const vscode = require("vscode");
const os = require("os");
const { extendMarkdownIt } = require("./markdown.js");

const SKILL = "sayshape-markdown";
const FILES = ["SKILL.md", "reference.md"];
const TOOLS = [
  { id: "claude", label: "Claude Code", folder: ".claude/skills" },
  { id: "agents", label: "Codex, Cursor and other tools", folder: ".agents/skills" },
];
const ASKED = "askedToTeach";

const target = (tool) => vscode.Uri.joinPath(vscode.Uri.file(os.homedir()), ...tool.folder.split("/"), SKILL);
const shown = (tool) => `~/${tool.folder}/${SKILL}`;

async function read(uri) {
  try {
    return new TextDecoder().decode(await vscode.workspace.fs.readFile(uri));
  } catch {
    return undefined;
  }
}

/** "none", "current" (what this version ships) or "different" (an older version, or one someone edited). */
async function status(context, tool) {
  const theirs = await Promise.all(FILES.map((f) => read(vscode.Uri.joinPath(target(tool), f))));
  if (theirs.every((t) => t === undefined)) return "none";
  const ours = await Promise.all(FILES.map((f) => read(vscode.Uri.joinPath(context.extensionUri, "skills", SKILL, f))));
  return ours.every((t, i) => t === theirs[i]) ? "current" : "different";
}

const confirm = async (question, yes) => (await vscode.window.showWarningMessage(question, { modal: true }, yes)) === yes;

/** Copies the skill in. True when it's there afterwards; false when the person kept their own version. */
async function add(context, tool) {
  const now = await status(context, tool);
  if (now === "current") return true;
  if (now === "different") {
    if (!(await confirm(`${shown(tool)} already has a SayShape skill that's older or has been edited. Replace it with this version?`, "Replace"))) return false;
  }
  for (const f of FILES) {
    await vscode.workspace.fs.copy(
      vscode.Uri.joinPath(context.extensionUri, "skills", SKILL, f),
      vscode.Uri.joinPath(target(tool), f), { overwrite: true });
  }
  return true;
}

/** Takes the skill's own files out, and the folder if nothing else is in it. */
async function remove(tool) {
  for (const f of FILES) {
    const uri = vscode.Uri.joinPath(target(tool), f);
    if ((await read(uri)) !== undefined) await vscode.workspace.fs.delete(uri, { useTrash: false });
  }
  const left = await vscode.workspace.fs.readDirectory(target(tool)).then((l) => l, () => [1]);
  if (left.length === 0) await vscode.workspace.fs.delete(target(tool));
}

async function choose(context) {
  const items = await Promise.all(TOOLS.map(async (tool) => {
    const now = await status(context, tool);
    return { label: tool.label, description: shown(tool), detail: now === "different" ? "Has an older or edited version" : undefined, picked: now !== "none", tool, now };
  }));
  const picked = await vscode.window.showQuickPick(items, {
    canPickMany: true,
    title: "Teach AI tools to write SayShape blocks",
    placeHolder: "Tick a tool to add the skill to its folder. Untick to remove it.",
  });
  if (!picked) return;
  const added = [], removed = [];
  for (const item of items) {
    if (picked.includes(item)) {
      if (item.now !== "current" && (await add(context, item.tool))) added.push(item.label);
    } else if (item.now !== "none") {
      if (item.now === "different" && !(await confirm(`${shown(item.tool)} is older or has been edited. Remove it anyway?`, "Remove"))) continue;
      await remove(item.tool);
      removed.push(item.label);
    }
  }
  const said = [added.length ? `Added for ${added.join(" and ")}. Start a new chat there to use it.` : "", removed.length ? `Removed for ${removed.join(" and ")}.` : ""].filter(Boolean).join(" ");
  if (said) vscode.window.showInformationMessage(said);
}

const guard = (work) => async (...args) => {
  try {
    await work(...args);
  } catch (error) {
    vscode.window.showErrorMessage(`SayShape couldn't change the skill files: ${error instanceof Error ? error.message : error}`);
  }
};

/** Once, the first time a preview opens on a computer that has Claude Code. */
async function offer(context) {
  if (context.globalState.get(ASKED)) return;
  const claude = TOOLS[0];
  const home = vscode.Uri.joinPath(vscode.Uri.file(os.homedir()), ".claude");
  const hasClaude = await vscode.workspace.fs.stat(home).then(() => true, () => false);
  if (!hasClaude || (await status(context, claude)) !== "none") return;
  await context.globalState.update(ASKED, true);
  const yes = "Teach Claude Code";
  const answer = await vscode.window.showInformationMessage(
    `Let Claude Code write SayShape blocks in your Markdown files? This adds a skill to ${shown(claude)}.`, yes, "Not now");
  if (answer === yes && (await add(context, claude))) {
    vscode.window.showInformationMessage("Done. Start a new Claude Code chat and ask for a plan or a budget as a Markdown file.");
  }
}

exports.activate = (context) => {
  context.subscriptions.push(vscode.commands.registerCommand("sayshape.teachAI", guard(() => choose(context))));
  void guard(offer)(context);
  return { extendMarkdownIt };
};
