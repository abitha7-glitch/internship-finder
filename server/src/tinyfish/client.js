// @ts-check
import { retryTransient, withTimeout, createLimiter, TtlCache } from "../lib/async.js";

const SEARCH_URL = "https://api.search.tinyfish.ai";
const FETCH_URL = "https://api.fetch.tinyfish.ai";
const AGENT_SSE_URL = "https://agent.tinyfish.ai/v1/automation/run-sse";

export class TinyFishError extends Error {
  /**
   * @param {string} message
   * @param {{ status?: number, code?: string }} [info]
   */
  constructor(message, info = {}) {
    super(message);
    this.name = "TinyFishError";
    this.status = info.status;
    this.code = info.code;
  }
}

/** @param {Response} res @param {string} label */
async function toError(res, label) {
  let code = "";
  let detail = "";
  try {
    const body = await res.json();
    const err = body?.error ?? body;
    code = err?.code ?? "";
    detail = err?.message ?? "";
  } catch {
    /* body was not JSON */
  }
  const hint =
    res.status === 401
      ? "Check TINYFISH_API_KEY in your .env file."
      : res.status === 402
        ? "The TinyFish wallet is out of credits."
        : res.status === 429
          ? "Rate limited by TinyFish."
          : "";
  return new TinyFishError(`${label} failed (${res.status}${code ? ` ${code}` : ""}). ${detail || hint}`.trim(), {
    status: res.status,
    code,
  });
}

/**
 * @typedef {{ position: number, site_name: string, title: string, snippet: string, url: string }} SearchResult
 * @typedef {{ url: string, final_url?: string, title?: string, description?: string, text?: string,
 *   published_date?: string, links?: string[], latency_ms?: number }} FetchResult
 * @typedef {{ url: string, error: string }} FetchError
 * @typedef {{ type: string, run_id?: string, purpose?: string, streaming_url?: string,
 *   status?: string, result?: any, error?: any }} AgentEvent
 */

/**
 * Thin wrapper over the three TinyFish REST APIs this project uses.
 * Adds: per-call timeouts, bounded concurrency, one retry on transient
 * failures, a session cache, and a usage counter shown in the UI.
 */
export class TinyFishClient {
  /**
   * @param {{ apiKey: string, cacheTtlMs: number, searchConcurrency: number, fetchConcurrency: number,
   *   agentConcurrency: number, searchTimeoutMs: number, fetchTimeoutMs: number, agentTimeoutMs: number }} opts
   * @param {typeof fetch} [fetchImpl] injectable for tests
   */
  constructor(opts, fetchImpl = globalThis.fetch) {
    this.opts = opts;
    this.fetchImpl = fetchImpl;
    this.cache = new TtlCache(opts.cacheTtlMs);
    this.searchLimit = createLimiter(opts.searchConcurrency);
    this.fetchLimit = createLimiter(opts.fetchConcurrency);
    this.agentLimit = createLimiter(opts.agentConcurrency);
  }

  get headers() {
    return { "X-API-Key": this.opts.apiKey, "Content-Type": "application/json", Accept: "application/json" };
  }

  /**
   * TinySearch. Free within the daily allowance, so it does the discovery work.
   * @param {string} query
   * @param {{ location?: string, usage?: Usage, signal?: AbortSignal }} [o]
   * @returns {Promise<SearchResult[]>}
   */
  async search(query, o = {}) {
    const key = `search:${o.location ?? ""}:${query}`;
    const cached = this.cache.get(key);
    if (cached) {
      o.usage?.hit("search");
      return cached;
    }
    const params = new URLSearchParams({ query });
    if (o.location) params.set("location", o.location);
    const results = await this.searchLimit(() =>
      retryTransient(() =>
        withTimeout(
          async (signal) => {
            const res = await this.fetchImpl(`${SEARCH_URL}?${params}`, { headers: this.headers, signal });
            if (!res.ok) throw await toError(res, "Search");
            const body = await res.json();
            return Array.isArray(body?.results) ? body.results : [];
          },
          this.opts.searchTimeoutMs,
          "Search",
          o.signal,
        ),
      ),
    );
    o.usage?.count("search");
    this.cache.set(key, results);
    return results;
  }

  /**
   * TinyFetch for up to 10 URLs per request. Per-URL failures come back in `errors`
   * instead of failing the whole batch.
   * @param {string[]} urls
   * @param {{ links?: boolean, usage?: Usage, signal?: AbortSignal, bypassCache?: boolean }} [o]
   * @returns {Promise<{ results: FetchResult[], errors: FetchError[] }>}
   */
  async fetchPages(urls, o = {}) {
    /** @type {FetchResult[]} */
    const results = [];
    /** @type {FetchError[]} */
    const errors = [];
    const todo = [];
    for (const url of urls) {
      const hit = o.bypassCache ? undefined : this.cache.get(`fetch:${o.links ? "l" : ""}:${url}`);
      if (hit) {
        o.usage?.hit("fetch");
        results.push(hit);
      } else todo.push(url);
    }
    const batches = [];
    for (let i = 0; i < todo.length; i += 10) batches.push(todo.slice(i, i + 10));

    await Promise.all(
      batches.map((batch) =>
        this.fetchLimit(async () => {
          try {
            const body = await retryTransient(() =>
              withTimeout(
                async (signal) => {
                  const res = await this.fetchImpl(FETCH_URL, {
                    method: "POST",
                    headers: this.headers,
                    signal,
                    body: JSON.stringify({
                      urls: batch,
                      format: "markdown",
                      links: Boolean(o.links),
                      per_url_timeout_ms: 45_000,
                    }),
                  });
                  if (!res.ok) throw await toError(res, "Fetch");
                  return res.json();
                },
                this.opts.fetchTimeoutMs,
                "Fetch",
                o.signal,
              ),
            );
            o.usage?.count("fetch", batch.length);
            for (const r of body?.results ?? []) {
              results.push(r);
              this.cache.set(`fetch:${o.links ? "l" : ""}:${r.url}`, r);
            }
            for (const e of body?.errors ?? []) {
              errors.push({ url: e.url, error: String(e.error ?? e.code ?? "unknown error") });
            }
          } catch (err) {
            for (const url of batch) errors.push({ url, error: /** @type {Error} */ (err).message });
          }
        }),
      ),
    );
    return { results, errors };
  }

  /**
   * TinyAgent over SSE so progress can be streamed to the UI while the run works.
   * Reserved for pages that need clicking, filtering or pagination.
   * @param {{ url: string, goal: string, stealth?: boolean }} task
   * @param {{ onEvent?: (e: AgentEvent) => void, usage?: Usage, signal?: AbortSignal }} [o]
   * @returns {Promise<{ status: string, result: any, error?: any, runId?: string }>}
   */
  async runAgent(task, o = {}) {
    const key = `agent:${task.url}:${task.goal}`;
    const cached = this.cache.get(key);
    if (cached) {
      o.usage?.hit("agent");
      return cached;
    }
    const outcome = await this.agentLimit(() =>
      withTimeout(
        async (signal) => {
          const res = await this.fetchImpl(AGENT_SSE_URL, {
            method: "POST",
            headers: { ...this.headers, Accept: "text/event-stream" },
            signal,
            body: JSON.stringify({
              url: task.url,
              goal: task.goal,
              browser_profile: task.stealth ? "stealth" : "lite",
              agent_config: { max_duration_seconds: Math.floor(this.opts.agentTimeoutMs / 1000) - 10 },
            }),
          });
          if (!res.ok || !res.body) throw await toError(res, "Agent");
          o.usage?.count("agent");
          return readAgentStream(res.body, o.onEvent);
        },
        this.opts.agentTimeoutMs,
        "Agent run",
        o.signal,
      ),
    );
    if (outcome.status === "COMPLETED") this.cache.set(key, outcome);
    return outcome;
  }
}

/**
 * Parses the run-sse stream. Each event is a `data: {json}` line followed by a blank line.
 * @param {ReadableStream<Uint8Array>} body
 * @param {(e: AgentEvent) => void} [onEvent]
 */
export async function readAgentStream(body, onEvent) {
  const decoder = new TextDecoder();
  let buffer = "";
  /** @type {{ status: string, result: any, error?: any, runId?: string } | null} */
  let complete = null;
  /** @type {string | undefined} */
  let runId;

  /** @param {string} block */
  const handle = (block) => {
    const data = block
      .split(/\r?\n/)
      .filter((l) => l.startsWith("data:"))
      .map((l) => l.slice(5).trimStart())
      .join("\n");
    if (!data) return;
    /** @type {AgentEvent} */
    let event;
    try {
      event = JSON.parse(data);
    } catch {
      return;
    }
    if (event.run_id) runId = event.run_id;
    onEvent?.(event);
    if (event.type === "COMPLETE") {
      complete = { status: event.status ?? "UNKNOWN", result: event.result, error: event.error, runId };
    }
  };

  for await (const chunk of /** @type {AsyncIterable<Uint8Array>} */ (/** @type {unknown} */ (body))) {
    buffer += decoder.decode(chunk, { stream: true });
    let idx;
    while ((idx = buffer.search(/\r?\n\r?\n/)) !== -1) {
      const block = buffer.slice(0, idx);
      buffer = buffer.slice(idx).replace(/^\r?\n\r?\n/, "");
      handle(block);
    }
  }
  if (buffer.trim()) handle(buffer);
  if (!complete) throw new TinyFishError("Agent stream ended without a COMPLETE event", { code: "stream_incomplete" });
  return /** @type {{ status: string, result: any, error?: any, runId?: string }} */ (complete);
}

/** Counts real API calls versus cache hits, so the economy of a run is visible. */
export class Usage {
  constructor() {
    this.calls = { search: 0, fetch: 0, agent: 0 };
    this.cacheHits = { search: 0, fetch: 0, agent: 0 };
  }
  /** @param {"search"|"fetch"|"agent"} kind @param {number} [n] */
  count(kind, n = 1) {
    this.calls[kind] += n;
  }
  /** @param {"search"|"fetch"|"agent"} kind */
  hit(kind) {
    this.cacheHits[kind] += 1;
  }
  toJSON() {
    return { calls: this.calls, cacheHits: this.cacheHits };
  }
}
