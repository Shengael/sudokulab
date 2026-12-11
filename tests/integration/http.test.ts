import { randomUUID } from "node:crypto";
import { afterEach, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { createApp } from "../../src/server/app.ts";
import { openStore } from "../../src/server/sqlite/store.ts";

const token = "test-mcp-secret-for-sudoku";
const password = "test-web-secret-for-sudoku";
const close: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const release of close.splice(0).reverse()) await release();
});

it("partage l’historique REST avec un vrai client MCP via Streamable HTTP", async () => {
  const app = createApp({ store: openStore(":memory:"), mcpToken: token });
  close.push(() => app.close());
  const address = await app.listen({ host: "127.0.0.1", port: 0 });
  const created = await app.inject({
    method: "POST", url: "/api/sessions", headers: { host: "localhost" },
    payload: { commandId: randomUUID(), size: 6, seed: "mcp" },
  });
  expect(created.statusCode).toBe(201);
  const started = created.json().state;
  const action = await app.inject({
    method: "POST", url: `/api/sessions/${started.sessionId}/actions`, headers: { host: "localhost" },
    payload: {
      commandId: randomUUID(), expectedEditRevision: 0,
      action: { type: "MARK_STUCK", text: "Une piste à vérifier" },
    },
  });
  expect(action.statusCode).toBe(200);

  const client = new Client({ name: "sudoku-integration-test", version: "1.0.0" });
  close.push(() => client.close());
  await expect(fetch(`${address}/mcp`)).resolves.toMatchObject({ status: 401 });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${address}/mcp`), {
    requestInit: { headers: { authorization: `Bearer ${token}` } },
  }));
  const { tools } = await client.listTools();
  expect(tools.map((tool) => tool.name).sort()).toEqual([
    "get_active_session", "get_available_deductions", "get_board_state", "get_events", "get_last_blockage",
    "get_last_blockages", "get_learning_history", "get_past_mistakes", "get_session_stats", "get_skill_stats", "validate_deduction",
  ]);
  expect(tools.every((tool) => tool.annotations?.readOnlyHint)).toBe(true);
  async function call(name: string, args?: Record<string, unknown>) {
    const result = await client.callTool({ name, arguments: args });
    expect(result.isError).not.toBe(true);
    const content = result.content as { type: "text"; text: string }[];
    return JSON.parse(content[0].text);
  }
  expect(await call("get_active_session")).toEqual({ sessionId: started.sessionId });
  const { sessionId } = started;
  const marker = await call("get_last_blockage", { sessionId });
  expect(marker.event).toEqual(action.json().event);
  const board = await call("get_board_state", { sessionId, at: marker.eventsThrough });
  expect(board).toEqual(marker.state);
  const page = await call("get_events", { sessionId, through: marker.eventsThrough, limit: 1 });
  expect(page).toMatchObject({ through: 2, nextAfter: 1, events: [{ type: "SESSION_STARTED" }] });
});

it("contrôle l’origine, le nom d’hôte, les données d’entrée et les deux accès", async () => {
  const app = createApp({
    store: openStore(":memory:"), publicOrigin: new URL("https://sudoku.test"), mcpToken: token, webPassword: password,
  });
  close.push(() => app.close());
  const host = "sudoku.test";
  const basic = `Basic ${Buffer.from(`player:${password}`).toString("base64")}`;
  expect((await app.inject({ url: "/api/sessions/active", headers: { host, authorization: `Bearer ${token}` } })).statusCode).toBe(401);
  expect((await app.inject({ url: "/mcp", headers: { host, authorization: basic } })).statusCode).toBe(401);
  expect((await app.inject({ url: "/health", headers: { host: "other.test", authorization: basic } })).statusCode).toBe(403);
  expect((await app.inject({ url: "/health", headers: { host, origin: "https://other.test", authorization: basic } })).statusCode).toBe(403);
  expect((await app.inject({ url: "/health", headers: { host, authorization: basic } })).statusCode).toBe(200);
  expect((await app.inject({
    method: "POST", url: "/api/sessions", headers: { host, origin: "https://sudoku.test", authorization: basic },
    payload: { commandId: randomUUID(), size: 6, seed: "bad", unauthorizedField: true },
  })).statusCode).toBe(400);
});

it("expose une séquence stable et garde les actions inactives hors de la grille courante", async () => {
  const app = createApp({ store: openStore(":memory:") });
  close.push(() => app.close());
  const headers = { host: "localhost" };
  const commandId = randomUUID();
  const create = (size: number, id = randomUUID()) => app.inject({
    method: "POST", url: "/api/sessions", headers, payload: { commandId: id, size, seed: "integrated" },
  });
  const first = (await create(6, commandId)).json().state;
  expect((await create(6, commandId)).json().state.sessionId).toBe(first.sessionId);
  expect((await create(9, commandId)).statusCode).toBe(409);
  const next = (await create(9)).json().state;
  const route = `/api/sessions/${first.sessionId}`;
  const obsolete = await app.inject({
    method: "POST", url: `${route}/actions`, headers,
    payload: { commandId: randomUUID(), expectedEditRevision: 0, action: { type: "MARK_STUCK" } },
  });
  expect(obsolete.statusCode).toBe(409);
  expect(obsolete.json().event.data.result).toEqual({ outcome: "rejected", reason: "inactive_session" });
  expect((await app.inject({ url: "/api/sessions/active", headers })).json().state.sessionId).toBe(next.sessionId);
  expect((await app.inject({ url: `${route}/last-blockage`, headers })).json()).toEqual({ blockage: null });
  const firstPage = await app.inject({ url: `${route}/events?limit=1&through=2`, headers });
  expect(firstPage.json()).toMatchObject({ nextAfter: 1, through: 2, events: [{ type: "SESSION_STARTED" }] });
  const secondPage = await app.inject({ url: `${route}/events?after=1&through=2&limit=1`, headers });
  expect(secondPage.json()).toMatchObject({ nextAfter: null, events: [{ source: "system", data: { action: { type: "PAUSE" } } }] });
  expect((await app.inject({ url: `${route}/events?after=4&through=2`, headers })).statusCode).toBe(400);
  expect((await app.inject({ url: `${route}?at=10`, headers })).statusCode).toBe(404);
  const exported = await app.inject({ url: `${route}/export`, headers });
  expect(exported.headers["content-disposition"]).toContain(".json");
  expect(exported.json().events).toHaveLength(3);
});

it("derrière Grotte, sépare l’accès web Authentik du MCP privé et accepte la sonde interne", async () => {
  const proxy = "trusted-grotte-proxy-fixture";
  const host = "sodokulab.valdez.fr";
  const mcpHost = "sodokulab-mcp.priv.valdez.fr";
  const app = createApp({
    store: openStore(":memory:"),
    publicOrigin: new URL("https://" + host),
    mcpOrigin: new URL("https://" + mcpHost),
    mcpToken: token,
    webProxyToken: proxy,
  });
  close.push(() => app.close());
  const bearer = "Bearer " + token;
  const proxyHeaders = { "x-grotte-app-token": proxy };
  expect((await app.inject({ url: "/health", headers: { host: "172.20.0.2:3000" } })).statusCode).toBe(200);
  expect((await app.inject({ url: "/api/sessions/active", headers: { host } })).statusCode).toBe(401);
  expect((await app.inject({ url: "/api/sessions/active", headers: { host, ...proxyHeaders } })).statusCode).toBe(200);
  expect((await app.inject({ url: "/api/sessions/active", headers: { host: mcpHost, ...proxyHeaders } })).statusCode).toBe(403);
  expect((await app.inject({ url: "/mcp", headers: { host, authorization: bearer } })).statusCode).toBe(403);
  expect((await app.inject({ url: "/mcp", headers: { host: mcpHost, ...proxyHeaders } })).statusCode).toBe(401);
  expect((await app.inject({ url: "/mcp", headers: { host: mcpHost, authorization: bearer } })).statusCode).toBe(405);
});
