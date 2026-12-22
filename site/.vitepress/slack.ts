// The "Add to Slack" link, for the home page and the docs. It opens Slack's own "create an app" page with
// SayShape's settings filled in: Slackbot connects to the public server, and there is nothing to type.
// The settings are a Slack app manifest: https://docs.slack.dev/ai/slackbot-mcp-client/

/** SayShape's public MCP server (deploy/cloud-run/Dockerfile). */
export const PUBLIC_MCP = "https://mcp.sayshape.workers.dev/mcp";

export const SLACK_MANIFEST = {
  display_information: { name: "SayShape" },
  features: { bot_user: { display_name: "SayShape" } },
  oauth_config: { scopes: { bot: ["mcp:connect"] } },
  mcp_servers: { sayshape: { url: PUBLIC_MCP, auth_type: "no_auth" } },
};

export const ADD_TO_SLACK = `https://api.slack.com/apps?new_app=1&manifest_json=${encodeURIComponent(JSON.stringify(SLACK_MANIFEST))}`;
