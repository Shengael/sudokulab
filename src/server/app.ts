import { createHash, timingSafeEqual } from "node:crypto";
import { existsSync } from "node:fs";
import { PassThrough } from "node:stream";
import { resolve } from "node:path";
import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import { z } from "zod";
import { commandSchema, newSessionSchema, forkCommand, sessionId, sequence, eventQuery } from "../contracts/game.ts";
import { answerAttempt, attemptHint, resourceId, startAttempt } from "../contracts/learning.ts";
import { archiveCommand } from "../session/archive.ts";
import { exportMarkdown } from "../session/markdown.ts";
import { registerMcp } from "./mcp.ts";
import { GameError, type GameStore } from "./sqlite/store.ts";

type Options = {
  store: GameStore;
  mcpToken?: string;
  mcpMode?: "observer" | "teacher";
  webPassword?: string;
  webProxyToken?: string;
  publicOrigin?: URL;
  mcpOrigin?: URL;
  webRoot?: string;
  logger?: boolean;
};

const pathSchema = z.strictObject({ sessionId });
const numberQuery = z.string().regex(/^\d+$/).transform(Number).pipe(sequence);
const restExportQuery = z.strictObject({ from: numberQuery.pipe(sequence.min(1)).optional(), through: numberQuery.optional() });
const restStateQuery = z.strictObject({ at: numberQuery.optional() });
const restEventQuery = z.strictObject({
  after: numberQuery.optional(),
  through: numberQuery.optional(),
  limit: numberQuery.pipe(eventQuery.shape.limit.unwrap()).optional(),
});

function read<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const result = schema.safeParse(value);
  if (!result.success) throw new GameError("invalid_input", 400, "Paramètres ou action invalides.");
  return result.data;
}

const digest = (value: string) => createHash("sha256").update(value).digest();
function matchesCredential(actual: string | undefined, expected: string) {
  return actual !== undefined && timingSafeEqual(digest(actual), digest(expected));
}

export function createApp({ store, mcpToken, mcpMode = "observer", webPassword, webProxyToken, publicOrigin, mcpOrigin, webRoot = resolve("dist"), logger }: Options) {
  const app = Fastify({ logger: logger ?? false, bodyLimit: 64 * 1024 });
  const localHosts = /^(localhost|127\.0\.0\.1|\[::1\])(:[0-9]+)?$/;
  app.addHook("onRequest", (request, reply, done) => {
    const path = request.url.split("?")[0];
    const isMcp = path === "/mcp";
    if (webProxyToken && path === "/health" && (request.method === "GET" || request.method === "HEAD")) {
      done();
      return;
    }
    const expectedOrigin = isMcp ? mcpOrigin ?? publicOrigin : publicOrigin;
    const origin = request.headers.origin;
    const host = request.headers.host;
    const localOrigin = origin?.startsWith("http://") && localHosts.test(origin.slice("http://".length));
    if (!host || (expectedOrigin ? host !== expectedOrigin.host : !localHosts.test(host)) ||
        (origin && (expectedOrigin ? origin !== expectedOrigin.origin : !localOrigin)) ||
        request.headers["sec-fetch-site"] === "cross-site") {
      reply.code(403).send({ code: "origin_forbidden", message: "Origine interdite." });
      return;
    }
    reply.header("cache-control", "no-store");
    if (isMcp) {
      if (!mcpToken || !matchesCredential(request.headers.authorization, `Bearer ${mcpToken}`)) {
        reply.header("www-authenticate", "Bearer").code(401).send({ code: "unauthorized", message: "Jeton MCP requis." });
        return;
      }
    } else if (webProxyToken) {
      const provided = request.headers["x-grotte-app-token"];
      if (!matchesCredential(typeof provided === "string" ? provided : undefined, webProxyToken)) {
        reply.code(401).send({ code: "unauthorized", message: "Accès via le proxy Authentik requis." });
        return;
      }
    } else if (webPassword) {
      const expected = `Basic ${Buffer.from(`player:${webPassword}`).toString("base64")}`;
      if (!matchesCredential(request.headers.authorization, expected)) {
        reply.header("www-authenticate", 'Basic realm="Sudoku Lab", charset="UTF-8"')
          .code(401).send({ code: "unauthorized", message: "Identifiants web requis." });
        return;
      }
    }
    done();
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof GameError) {
      return reply.code(error.statusCode).send({ code: error.code, message: error.message });
    }
    const knownStatus = (error as { statusCode?: number }).statusCode;
    if (knownStatus && knownStatus >= 400 && knownStatus < 500) {
      return reply.code(knownStatus).send({ code: "invalid_request", message: "Requête invalide." });
    }
    request.log.error({ err: error }, "Request failed");
    return reply.code(500).send({ code: "internal_error", message: "Erreur interne." });
  });
  app.get("/health", () => ({ status: "ok" }));
  app.get("/api/sessions/active", () => {
    const id = store.activeId();
    return { state: id ? store.board(id) : null };
  });
  app.post("/api/sessions", (request, reply) => {
    const state = store.create(read(newSessionSchema, request.body));
    return reply.code(201).send({ state });
  });
  const liveStreams = new Set<PassThrough>();
  app.addHook("preClose", () => { for (const stream of liveStreams) stream.destroy(); });
  app.get("/api/live", (_, reply) => {
    const stream = new PassThrough();
    liveStreams.add(stream);
    function send(data: string) {
      if (!stream.write(data)) stream.destroy();
    }
    const unsubscribe = store.subscribe((sessionId) => send(`event: updated\ndata: ${sessionId}\n\n`));
    const heartbeat = setInterval(() => send(": heartbeat\n\n"), 15_000);
    stream.once("close", () => {
      clearInterval(heartbeat);
      unsubscribe();
      liveStreams.delete(stream);
    });
    reply.raw.once("close", () => stream.destroy());
    send(": ready\n\n");
    return reply.type("text/event-stream; charset=utf-8")
      .header("cache-control", "no-cache, no-transform")
      .header("x-accel-buffering", "no").send(stream);
  });
  app.post("/api/sessions/:sessionId/forks", (request, reply) => {
    const { sessionId } = read(pathSchema, request.params);
    return reply.code(201).send({ state: store.fork(sessionId, read(forkCommand, request.body)) });
  });
  app.get("/api/sessions/:sessionId", (request) => {
    const { sessionId } = read(pathSchema, request.params);
    const { at } = read(restStateQuery, request.query);
    return { state: store.board(sessionId, at) };
  });
  app.post("/api/sessions/:sessionId/actions", (request, reply) => {
    const { sessionId } = read(pathSchema, request.params);
    const command = read(commandSchema, request.body);
    if (command.action.type === "SET_ANNOTATION") {
      throw new GameError("forbidden_action", 403, "Cette commande est réservée au professeur.");
    }
    const result = store.act(sessionId, command);
    const action = result.event.type === "ACTION" ? result.event.data.result : undefined;
    if (action?.outcome === "rejected") {
      const conflict = ["stale_state", "inactive_session"].includes(action.reason);
      return reply.code(conflict ? 409 : 422).send(result);
    }
    return result;
  });
  app.get("/api/sessions/:sessionId/events", (request) => {
    const { sessionId } = read(pathSchema, request.params);
    return store.list(sessionId, read(restEventQuery, request.query));
  });
  app.get("/api/sessions/:sessionId/last-blockage", (request) => {
    const { sessionId } = read(pathSchema, request.params);
    return { blockage: store.lastBlockage(sessionId) };
  });
  app.post("/api/sessions/import", { bodyLimit: 2 * 1024 * 1024 }, (request, reply) =>
    reply.code(201).send({ state: store.importSession(read(archiveCommand, request.body)) }));
  app.get("/api/sessions/:sessionId/export", (request, reply) => {
    const { sessionId } = read(pathSchema, request.params);
    const { from, through } = read(restExportQuery, request.query);
    return reply
      .header("content-disposition", `attachment; filename="sudoku-${sessionId}.json"`)
      .send(store.exportSession(sessionId, from, through));
  });

  app.get("/api/sessions/:sessionId/logic", (request) => {
    const { sessionId } = read(pathSchema, request.params);
    const { at } = read(restStateQuery, request.query);
    return store.logic(sessionId, at);
  });
  app.get("/api/sessions/:sessionId/hypotheses/:hypothesisId/validation", (request) => {
    const { sessionId, hypothesisId } = read(pathSchema.extend({ hypothesisId: z.uuid() }), request.params);
    const { at } = read(restStateQuery, request.query);
    return store.validateHypothesis(sessionId, hypothesisId, at);
  });
  app.get("/api/sessions/:sessionId/export.md", (request, reply) => {
    const { sessionId } = read(pathSchema, request.params);
    const { at } = read(restStateQuery, request.query);
    const data = store.exportSession(sessionId);
    if (at !== undefined && (at < 1 || at > data.through)) {
      throw new GameError("event_not_found", 404, "Événement introuvable.");
    }
    return reply.type("text/markdown; charset=utf-8")
      .header("content-disposition", `attachment; filename="sudoku-${sessionId}.md"`)
      .send(exportMarkdown(data.events.slice(0, at ?? data.through)));
  });

  app.get("/api/progress", () => store.progress());
  app.get("/api/learning", () => store.learning.catalog());
  app.post("/api/learning/exercises/:exerciseId/attempts", (request, reply) => {
    const { exerciseId } = read(z.strictObject({ exerciseId: resourceId }), request.params);
    return reply.code(201).send(store.learning.start(exerciseId, read(startAttempt, request.body)));
  });
  app.post("/api/learning/attempts/:attemptId/hint", (request) => {
    const { attemptId } = read(z.strictObject({ attemptId: z.uuid() }), request.params);
    return store.learning.hint(attemptId, read(attemptHint, request.body));
  });
  app.post("/api/learning/attempts/:attemptId/answer", (request) => {
    const { attemptId } = read(z.strictObject({ attemptId: z.uuid() }), request.params);
    return store.learning.answer(attemptId, read(answerAttempt, request.body));
  });

  registerMcp(app, store, mcpMode);
  if (existsSync(webRoot)) app.register(fastifyStatic, { root: webRoot });
  app.addHook("onClose", () => store.close());
  return app;
}
