import { createApp } from "./app.ts";
import { openStore } from "./sqlite/store.ts";

const host = process.env.HOST ?? "127.0.0.1";
const nonLocal = !["localhost", "127.0.0.1", "::1"].includes(host);
const port = Number(process.env.PORT ?? "3000");
const mcpToken = process.env.MCP_TOKEN || undefined;
const webPassword = process.env.WEB_PASSWORD || undefined;
const webProxyToken = process.env.WEB_PROXY_TOKEN || undefined;
const mcpMode = process.env.MCP_MODE || "teacher";
if (mcpMode !== "observer" && mcpMode !== "teacher") throw new Error("MCP_MODE must be observer or teacher");
function httpsOrigin(value: string | undefined, variable: string): URL | undefined {
  if (!value) return undefined;
  const url = new URL(value);
  if (url.protocol !== "https:" || url.href !== url.origin + "/") {
    throw new Error(variable + " must be an HTTPS origin without a path");
  }
  return url;
}
const publicOrigin = httpsOrigin(process.env.PUBLIC_ORIGIN, "PUBLIC_ORIGIN");
const mcpOrigin = httpsOrigin(process.env.MCP_ORIGIN, "MCP_ORIGIN");

if (nonLocal && (!publicOrigin || !(webPassword || webProxyToken) || !mcpToken)) {
  throw new Error("A non-loopback listener requires PUBLIC_ORIGIN, a web credential and MCP_TOKEN");
}
if (webProxyToken && (!mcpOrigin || mcpOrigin.host === publicOrigin?.host || webPassword)) {
  throw new Error("Proxy mode requires a separate MCP_ORIGIN and no WEB_PASSWORD");
}
const credentials = [webPassword, webProxyToken, mcpToken].filter(value => value !== undefined);
if (credentials.some(value => value.length < 16)) {
  throw new Error("Web and MCP credentials must each have at least 16 characters");
}
if (new Set(credentials).size !== credentials.length) throw new Error("Use different web and MCP credentials");

const store = openStore(process.env.DATABASE_PATH ?? "data/sudoku.sqlite");
const app = createApp({ store, publicOrigin, mcpOrigin, webPassword, webProxyToken, mcpToken, mcpMode, logger: true });
await app.listen({ host, port });
process.once("SIGINT", () => { void app.close(); });
process.once("SIGTERM", () => { void app.close(); });
