// The entry for VS Code for the Web: blocks draw, but there is no home folder to add a skill to.
const vscode = require("vscode");
const { extendMarkdownIt } = require("./markdown.js");

exports.activate = (context) => {
  context.subscriptions.push(vscode.commands.registerCommand("sayshape.teachAI", () =>
    vscode.window.showInformationMessage("This adds files to your computer, so it needs the VS Code app. Open this extension there and run it again.")));
  return { extendMarkdownIt };
};
