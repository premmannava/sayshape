// The home page's questions and answers. The page shows them, and config.ts gives the same
// text to search engines as FAQPage structured data (schema.org), so the two never differ.
// Plain text only: search engines show the answers as they are.

export interface Faq {
  q: string;
  a: string;
}

export const FAQ: readonly Faq[] = [
  {
    q: "What is SayShape?",
    a: "SayShape is a free, open-source generative UI library. Instead of answering in text, your AI answers with a working screen you can use: change a value and the answer updates, without asking again. The screen appears while the AI is still writing it.",
  },
  {
    q: "How do I show charts in an AI chatbot?",
    a: "A model can only write text, so something has to draw the chart. With SayShape, the model writes a few lines describing it, and SayShape draws an interactive chart in your chat while the model is still writing. It works with any model that writes text, in React, Vue, Svelte, Angular or plain JavaScript.",
  },
  {
    q: "Is SayShape free and open source?",
    a: "Yes. SayShape is free and MIT licensed, and its source is on GitHub. There is no account to make and no API key to pay for: in the AI apps you already use, their own model writes the screens.",
  },
  {
    q: "Which AI apps does it work with?",
    a: "Run npx -y sayshape-mcp install to add it to Claude Desktop, Claude Code, Cursor, VS Code, Codex or Antigravity on your computer. On Claude on the web or ChatGPT, add https://mcp.sayshape.workers.dev/mcp as a custom connector. For Slack, use the Add to Slack button on this page, then ask Slackbot.",
  },
  {
    q: "Can I use it in my own app, with my own model?",
    a: "Yes. Install it with npm install sayshape, pass in your model's streamed text, and it draws the screen line by line. It works with any model that writes text, and has React, Vue and Svelte wrappers, and a web component for Angular and plain HTML. Your app keeps the data, the actions and the look.",
  },
  {
    q: "Is it safe to show what an AI writes?",
    a: "Yes. The AI only describes a screen in a few lines of text. That text can never run code on your computer, and it can't set its own colors or fonts, so every screen matches the app it appears in.",
  },
  {
    q: "Does SayShape store what I send?",
    a: "No. SayShape's server and website keep nothing you send: no accounts, no cookies, no tracking. The privacy page has the details.",
  },
];

/** FAQPage structured data for the home page's head. */
export const faqStructuredData = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQ.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
};
