// @ts-check
import http from "node:http";
import { randomUUID } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { config, ROOT_DIR } from "./config.js";
import { TinyFishClient } from "./tinyfish/client.js";
import { buildRequest } from "./pipeline/profile.js";
import { createContext } from "./pipeline/context.js";
import { runSearch, STAGES } from "./pipeline/pipeline.js";
import { rank, skillGaps } from "./pipeline/ranking.js";
import { toCsv, toIcs, publicRecord } from "./pipeline/export.js";

const client = new TinyFishClient({ apiKey: config.tinyfishApiKey, ...config });
const DIST = path.join(ROOT_DIR, "frontend", "dist");
const MAX_ACTIVE_SEARCHES = 2;
let activeSearches = 0;

/**
 * Finished runs, kept in memory for this server session only so exports and
 * re-ranking need no new web calls. Nothing is written to disk.
 * @type {Map<string, { request: any, result: Awaited<ReturnType<typeof runSearch>>, finishedAt: string }>}
 */
const runs = new Map();

/** @param {http.ServerResponse} res @param {number} status @param {unknown} body */
function json(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

/** @param {http.IncomingMessage} req */
async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 100_000) throw Object.assign(new Error("Request body too large"), { status: 413 });
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  } catch {
    throw Object.assign(new Error("Request body is not valid JSON"), { status: 400 });
  }
}

/** @param {Awaited<ReturnType<typeof runSearch>>} r @param {string} id @param {string} mode */
function resultPayload(r, id, mode) {
  return {
    runId: id,
    mode,
    results: r.postings.map(publicRecord),
    coverage: r.coverage,
    gaps: r.gaps,
    failures: r.failures,
    usage: r.usage,
    emptyReason: r.emptyReason,
    finishedAt: new Date().toISOString(),
  };
}

/** @param {http.IncomingMessage} req @param {http.ServerResponse} res */
async function handleSearch(req, res) {
  if (!config.tinyfishApiKey) {
    return json(res, 503, { error: "TINYFISH_API_KEY is not set. Copy .env.example to .env, add your key and restart the server." });
  }
  const parsed = buildRequest(await readJson(req));
  if (parsed.ok === false) return json(res, 400, { error: parsed.errors.join(" "), errors: parsed.errors });
  if (activeSearches >= MAX_ACTIVE_SEARCHES) return json(res, 429, { error: "Two searches are already running. Try again when one finishes." });

  activeSearches++;
  const id = randomUUID();
  const controller = new AbortController();
  res.on("close", () => {
    if (!res.writableFinished) controller.abort(new Error("Client disconnected"));
  });

  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  /** @param {string} event @param {unknown} data */
  const send = (event, data) => {
    if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };
  const keepAlive = setInterval(() => res.write(": ping\n\n"), 15_000);

  send("run", { runId: id, stages: STAGES, request: parsed.request });
  const ctx = createContext({ client, config, emit: send, signal: controller.signal });
  try {
    const result = await runSearch(parsed.request, ctx);
    runs.set(id, { request: parsed.request, result, finishedAt: new Date().toISOString() });
    if (runs.size > 50) runs.delete(/** @type {string} */ (runs.keys().next().value));
    send("result", resultPayload(result, id, parsed.request.mode));
  } catch (err) {
    send("error", { message: /** @type {Error} */ (err).message, failures: ctx.failures });
  } finally {
    clearInterval(keepAlive);
    activeSearches--;
    res.end();
  }
}

/** Re-scores a finished run against an edited profile. No new web calls. */
async function handleRerank(/** @type {http.IncomingMessage} */ req, /** @type {http.ServerResponse} */ res, /** @type {string} */ id) {
  const run = runs.get(id);
  if (!run) return json(res, 404, { error: "That run is no longer in memory. Run a new search." });
  const parsed = buildRequest(await readJson(req));
  if (parsed.ok === false) return json(res, 400, { error: parsed.errors.join(" "), errors: parsed.errors });
  const copies = run.result.postings.map((p) => structuredClone(p));
  const ranked = rank(copies, { ...parsed.request, mode: run.request.mode });
  const result = { ...run.result, postings: ranked, gaps: skillGaps(ranked) };
  json(res, 200, resultPayload(result, id, run.request.mode));
}

/** @param {http.ServerResponse} res @param {string} id @param {string} format */
function handleExport(res, id, format) {
  const run = runs.get(id);
  if (!run) return json(res, 404, { error: "That run is no longer in memory. Run a new search." });
  const stamp = run.finishedAt.slice(0, 16).replace(/[:T]/g, "-");
  const postings = run.result.postings;
  /** @type {Record<string, [string, string]>} */
  const kinds = {
    csv: ["text/csv; charset=utf-8", toCsv(postings)],
    json: ["application/json; charset=utf-8", JSON.stringify({ exported_at: new Date().toISOString(), search: run.request, results: postings.map(publicRecord), failures: run.result.failures }, null, 2)],
    ics: ["text/calendar; charset=utf-8", toIcs(postings)],
  };
  const kind = kinds[format];
  if (!kind) return json(res, 400, { error: "Format must be csv, json or ics." });
  res.writeHead(200, { "Content-Type": kind[0], "Content-Disposition": `attachment; filename="internships-${stamp}.${format}"` });
  res.end(kind[1]);
}

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".woff": "font/woff", ".png": "image/png", ".ico": "image/x-icon" };

/** Serves the built frontend so one `npm start` runs the whole app. */
async function serveStatic(/** @type {http.ServerResponse} */ res, /** @type {string} */ urlPath) {
  const safe = path.normalize(decodeURIComponent(urlPath)).replace(/^(\.\.[/\\])+/, "");
  let file = path.join(DIST, safe);
  if (!file.startsWith(DIST)) return json(res, 403, { error: "Forbidden" });
  try {
    if (!(await stat(file)).isFile()) throw new Error("dir");
  } catch {
    file = path.join(DIST, "index.html");
  }
  try {
    const body = await readFile(file);
    res.writeHead(200, { "Content-Type": /** @type {Record<string,string>} */ (MIME)[path.extname(file)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    json(res, 404, { error: "Frontend not built. Run `npm run build`, or use `npm run dev` during development." });
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  try {
    if (url.pathname === "/api/health" && req.method === "GET") {
      return json(res, 200, {
        ok: true,
        tinyfishConfigured: Boolean(config.tinyfishApiKey),
        budgets: { searchQueries: config.maxSearchQueries, detailPages: config.maxDetailPages, agentRuns: config.maxAgentRuns, verifyTopN: config.verifyTopN },
      });
    }
    if (url.pathname === "/api/search" && req.method === "POST") return await handleSearch(req, res);
    const rerank = url.pathname.match(/^\/api\/runs\/([\w-]+)\/rerank$/);
    if (rerank && req.method === "POST") return await handleRerank(req, res, rerank[1]);
    const exp = url.pathname.match(/^\/api\/runs\/([\w-]+)\/export$/);
    if (exp && req.method === "GET") return handleExport(res, exp[1], url.searchParams.get("format") ?? "json");
    if (url.pathname.startsWith("/api/")) return json(res, 404, { error: "Unknown API route" });
    return await serveStatic(res, url.pathname);
  } catch (err) {
    const e = /** @type {Error & { status?: number }} */ (err);
    if (!res.headersSent) json(res, e.status ?? 500, { error: e.message });
    else res.end();
  }
});

server.listen(config.port, () => {
  console.log(`internship-finder API on http://localhost:${config.port}`);
  if (!config.tinyfishApiKey) console.warn("TINYFISH_API_KEY is not set. Searches will be refused until it is.");
});
