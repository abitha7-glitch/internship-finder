// End-to-end run of the pipeline against a fake TinyFish API, offline.
// The fake returns fictional pages so the test checks the plumbing (budgets,
// failures, merging, verification), not any real employer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { TinyFishClient, readAgentStream } from "../src/tinyfish/client.js";
import { createContext } from "../src/pipeline/context.js";
import { runSearch } from "../src/pipeline/pipeline.js";
import { buildRequest } from "../src/pipeline/profile.js";
import { GREENHOUSE_POSTING, PLATFORM_POSTING } from "./fixtures/pages.js";

const GH = "https://job-boards.greenhouse.io/examplelabs/jobs/4012345";
const LI = "https://internshala.com/internship/detail/data-science-internship-in-chennai-at-example-analytics-1";
const BLOCKED = "https://jobs.lever.co/blockedco/9a1b2c3d-1111-2222-3333-444455556666";

function fakeTinyFish() {
  const calls = { search: 0, fetch: 0, agent: 0 };
  /** @type {typeof fetch} */
  const impl = async (input, init) => {
    const url = String(input);
    if (url.startsWith("https://api.search.tinyfish.ai")) {
      calls.search++;
      return Response.json({
        query: new URL(url).searchParams.get("query"),
        results: [
          { position: 1, site_name: "greenhouse.io", title: "Job Application for Software Engineering Intern, Summer 2027 at Example Labs", snippet: "", url: GH },
          { position: 2, site_name: "internshala.com", title: "Data Science Internship at Example Analytics", snippet: "", url: LI },
          { position: 3, site_name: "lever.co", title: "Blocked Co - Backend Intern", snippet: "", url: BLOCKED },
          { position: 4, site_name: "medium.com", title: "How I got my internship", snippet: "", url: "https://medium.com/x" },
        ],
      });
    }
    if (url.startsWith("https://api.fetch.tinyfish.ai")) {
      calls.fetch++;
      const { urls } = JSON.parse(String(init?.body));
      const pages = {
        [GH]: { title: "Job Application for Software Engineering Intern, Summer 2027 at Example Labs", text: GREENHOUSE_POSTING },
        [LI]: { title: "Data Science Internship at Example Analytics in Chennai", text: PLATFORM_POSTING },
      };
      return Response.json({
        results: urls.filter((u) => pages[u]).map((u) => ({ url: u, final_url: u, ...pages[u], links: [] })),
        errors: urls.filter((u) => !pages[u]).map((u) => ({ url: u, error: "bot_blocked" })),
      });
    }
    return new Response("not found", { status: 404 });
  };
  return { impl, calls };
}

const testConfig = {
  port: 0, tinyfishApiKey: "test", maxSearchQueries: 3, maxDetailPages: 10, maxAgentRuns: 0, verifyTopN: 5,
  searchConcurrency: 2, fetchConcurrency: 2, agentConcurrency: 1, searchTimeoutMs: 5000, fetchTimeoutMs: 5000,
  agentTimeoutMs: 5000, cacheTtlMs: 60_000,
};

test("a full run reads live-style pages, reports failures and verifies the shortlist", async () => {
  const { impl, calls } = fakeTinyFish();
  const client = new TinyFishClient({ apiKey: "test", ...testConfig }, impl);
  const events = [];
  const ctx = createContext({ client, config: /** @type {any} */ (testConfig), emit: (e, d) => events.push([e, d]) });
  const parsed = buildRequest({ mode: "discover", skills: "React, JavaScript, SQL", roles: "Software engineering intern", gradYear: 2027, preferences: { location: "Bengaluru" } });
  assert.ok(parsed.ok);

  const out = await runSearch(parsed.request, ctx);

  assert.equal(calls.search, 3, "search budget respected");
  assert.equal(out.postings.length, 2);
  const top = out.postings[0];
  assert.equal(top.company, "Example Labs");
  assert.equal(top.deadline, "2027-01-15");
  assert.equal(top.status, "open");
  assert.equal(top.source_type, "employer_ats");
  assert.ok(top.match_score > out.postings[1].match_score);
  // One blocked source is reported, and the search still finished.
  assert.ok(out.failures.some((f) => f.source === BLOCKED && /bot protection/i.test(f.reason)));
  // Repeated queries hit the session cache, not the API.
  assert.ok(out.usage.cacheHits.fetch === 0);
  assert.ok(events.some(([e]) => e === "partial"));
});

test("agent SSE stream is parsed into progress events and a final result", async () => {
  const lines = [
    'data: {"type":"STARTED","run_id":"run_1","timestamp":"t"}\n\n',
    'data: {"type":"PROGRESS","run_id":"run_1","purpose":"Typing intern into search","timestamp":"t"}\n\n',
    'data: {"type":"HEARTBEAT","timestamp":"t"}\n\n',
    'data: {"type":"COMPLETE","run_id":"run_1","status":"COMPLETED","result":{"postings":[]},"timestamp":"t"}\n\n',
  ];
  const stream = new ReadableStream({
    start(c) {
      for (const l of lines) c.enqueue(new TextEncoder().encode(l));
      c.close();
    },
  });
  const seen = [];
  const out = await readAgentStream(stream, (e) => seen.push(e.type));
  assert.deepEqual(seen, ["STARTED", "PROGRESS", "HEARTBEAT", "COMPLETE"]);
  assert.equal(out.status, "COMPLETED");
  assert.equal(out.runId, "run_1");
});

test("a source timeout does not stop the other sources", async () => {
  /** @type {typeof fetch} */
  const slow = async (input, init) => {
    if (String(input).includes("search")) {
      return new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal?.reason)));
    }
    return Response.json({ results: [], errors: [] });
  };
  const cfg = { ...testConfig, searchTimeoutMs: 50 };
  const client = new TinyFishClient({ apiKey: "test", ...cfg }, slow);
  const ctx = createContext({ client, config: /** @type {any} */ (cfg) });
  const parsed = buildRequest({ mode: "discover", skills: "Python", roles: "Data intern" });
  assert.ok(parsed.ok);
  const out = await runSearch(parsed.request, ctx);
  assert.equal(out.postings.length, 0);
  assert.equal(out.failures.length, 3);
  assert.ok(out.failures.every((f) => /timed out/.test(f.reason)));
  assert.match(out.emptyReason ?? "", /no internship postings/i);
});
