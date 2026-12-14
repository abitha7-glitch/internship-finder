// @ts-check
// Stage 3: extraction. Careers boards are turned into posting links, then each
// posting is opened and read. TinyFetch does the reading; TinyAgent is used only
// where a page needs searching, filtering or paging, or renders nothing to Fetch.
import { classifySource } from "../knowledge/sources.js";
import { looksLikeInternship, roleCore } from "../knowledge/roles.js";
import { extractFields, plain } from "./fields.js";

/**
 * @typedef {import("./discovery.js").Candidate} Candidate
 * @typedef {import("./discovery.js").Board} Board
 * @typedef {import("./context.js").RunContext} RunContext
 * @typedef {import("./fields.js").PostingFields} PostingFields
 * @typedef {{ candidate: Candidate, finalUrl: string, fields: PostingFields, retrievedAt: string,
 *   viaAgent: boolean, employerLinks: string[] }} ExtractedPage
 */

// Boards whose public pages list every opening as plain links, so Fetch is enough.
const LINK_LIST_BOARDS = new Set(["Greenhouse", "Lever", "Ashby", "SmartRecruiters", "Workable", "Recruitee", "Teamtailor", "BambooHR"]);

/** Turns TinyFetch error strings into something a student can act on. @param {string} raw */
export function explainFetchError(raw) {
  const e = raw.toLowerCase();
  if (e.includes("bot")) return "Blocked by bot protection. Not bypassed.";
  if (e.includes("login")) return "Page requires a login. Not bypassed.";
  if (e.includes("captcha")) return "Page shows a CAPTCHA. Not bypassed.";
  if (e.includes("not_found") || e.includes("404")) return "Page not found (removed or expired).";
  if (e.includes("timeout") || e.includes("timed out")) return "Timed out while loading.";
  if (e.includes("empty")) return "Page loaded but had no readable content.";
  return raw;
}

/**
 * TinyAgent results arrive as an object or as text containing JSON.
 * @param {any} result
 */
export function parseAgentJson(result) {
  if (result && typeof result === "object") return result;
  if (typeof result !== "string") return null;
  try {
    return JSON.parse(result);
  } catch {
    const m = result.match(/\{[\s\S]*\}/);
    if (!m) return null;
    try {
      return JSON.parse(m[0]);
    } catch {
      return null;
    }
  }
}

/** Markdown links whose text looks like an internship title. @param {string} markdown @param {string} base */
export function internshipLinks(markdown, base) {
  const out = [];
  const re = /\[([^\]]{3,160})\]\((\S+?)(?:\s+"[^"]*")?\)/g;
  let m;
  while ((m = re.exec(markdown))) {
    const text = plain(m[1]);
    if (!looksLikeInternship(text)) continue;
    try {
      const url = new URL(m[2], base).href;
      out.push({ title: text, url });
    } catch {
      /* ignore malformed link */
    }
  }
  return out;
}

/**
 * @param {Board} board
 * @param {string[]} roles
 * @param {string} location
 */
export function boardGoal(board, roles, location) {
  const role = roleCore(roles[0] ?? "");
  return [
    `You are on the careers website of ${board.company}. List the internship openings that are currently shown.`,
    `Internship means the title contains intern, internship, trainee, apprentice, co-op or summer analyst.`,
    `If the site has a search box or filters, search for "intern"${role ? ` (prefer ${role} roles)` : ""}${location ? ` and filter to ${location} if that filter exists` : ""}.`,
    `Look through at most 3 pages of results. Open nothing else.`,
    `Do not log in, do not apply, and do not fill in any application form. If a login wall or CAPTCHA appears, stop and set "blocked" to true.`,
    `Return only JSON in this shape: {"postings":[{"title":"","location":"","url":"absolute link to the posting","posted":"as shown or null","deadline":"as shown or null"}],"blocked":false,"note":""}.`,
    `Copy titles and dates exactly as shown. If no internships are listed, return an empty postings list.`,
  ].join(" ");
}

const DETAIL_GOAL = [
  "Read this job posting. Do not apply, log in or fill in any form.",
  'Return only JSON: {"title":"","company":"","location":"","work_mode":"remote, hybrid, on-site or null","duration":"as stated or null",',
  '"stipend":"as stated or null","deadline":"as stated or null","posted":"as stated or null","eligibility":["exact sentences about degree, batch or graduation year"],',
  '"requirements":"the skills and qualifications section, copied","responsibilities":["up to 4 items"],"is_closed":false}.',
  "Use null for anything the page does not state. Never invent values.",
].join(" ");

/**
 * Collects posting links from careers boards (target-company mode).
 * @param {Board[]} boards
 * @param {import("./profile.js").SearchRequest} req
 * @param {RunContext} ctx
 * @returns {Promise<Candidate[]>}
 */
export async function collectFromBoards(boards, req, ctx) {
  /** @type {Candidate[]} */
  const found = [];
  const linkBoards = boards.filter((b) => b.source.platform && LINK_LIST_BOARDS.has(b.source.platform));
  const agentBoards = boards.filter((b) => !linkBoards.includes(b));

  if (linkBoards.length) {
    const { results, errors } = await ctx.client.fetchPages(
      linkBoards.map((b) => b.url),
      { links: true, usage: ctx.usage, signal: ctx.signal },
    );
    for (const e of errors) {
      const board = linkBoards.find((b) => b.url === e.url);
      ctx.failSource(e.url, explainFetchError(e.error), board?.company);
    }
    for (const r of results) {
      const board = linkBoards.find((b) => b.url === r.url || b.url === r.final_url);
      if (!board) continue;
      const links = internshipLinks(r.text ?? "", r.final_url ?? r.url);
      ctx.emit("log", { stage: "extraction", message: `${board.company}: ${links.length} internship links on ${board.source.platform} board` });
      if (links.length === 0 && (r.text ?? "").length < 400) agentBoards.push(board);
      for (const l of links) {
        const source = classifySource(l.url);
        if (!source) continue;
        found.push({ url: l.url, source, searchTitle: l.title, snippet: "", foundBy: "target", targetCompany: board.company, query: `board: ${board.url}` });
      }
    }
  }

  await Promise.all(
    agentBoards.map(async (board) => {
      if (ctx.agentBudget() <= 0) {
        ctx.failSource(board.url, "Skipped: agent budget for this search is used up (raise MAX_AGENT_RUNS to include it)", board.company);
        return;
      }
      ctx.spendAgent();
      ctx.emit("agent", { company: board.company, url: board.url, state: "started" });
      try {
        const outcome = await ctx.client.runAgent(
          { url: board.url, goal: boardGoal(board, req.roles, req.preferences.location) },
          {
            usage: ctx.usage,
            signal: ctx.signal,
            onEvent: (e) => {
              if (e.type === "PROGRESS" && e.purpose) ctx.emit("agent", { company: board.company, url: board.url, state: "progress", message: e.purpose });
              if (e.type === "STREAMING_URL" && e.streaming_url) ctx.emit("agent", { company: board.company, url: board.url, state: "watch", streamingUrl: e.streaming_url });
            },
          },
        );
        const data = parseAgentJson(outcome.result);
        if (outcome.status !== "COMPLETED" || !data) {
          ctx.failSource(board.url, `Agent run ${outcome.status.toLowerCase()}${outcome.error?.message ? `: ${outcome.error.message}` : ""}`, board.company);
          ctx.emit("agent", { company: board.company, url: board.url, state: "failed" });
          return;
        }
        if (data.blocked) {
          ctx.failSource(board.url, `Login wall or CAPTCHA reported by the agent. Not bypassed.${data.note ? ` ${data.note}` : ""}`, board.company);
          ctx.emit("agent", { company: board.company, url: board.url, state: "blocked" });
          return;
        }
        const postings = Array.isArray(data.postings) ? data.postings : [];
        let kept = 0;
        for (const p of postings) {
          if (!p || typeof p.url !== "string" || !looksLikeInternship(String(p.title ?? ""))) continue;
          let url;
          try {
            url = new URL(p.url, board.url).href;
          } catch {
            continue;
          }
          const source = classifySource(url) ?? board.source;
          found.push({
            url,
            source: { ...source, isPosting: true, sourceType: source.sourceType === "other" ? board.source.sourceType : source.sourceType },
            searchTitle: String(p.title),
            snippet: "",
            foundBy: "target",
            targetCompany: board.company,
            query: `agent: ${board.url}`,
            agentFields: { location: p.location ?? null, posted: p.posted ?? null, deadline: p.deadline ?? null },
          });
          kept++;
        }
        ctx.emit("agent", { company: board.company, url: board.url, state: "done", message: `${kept} internship postings found` });
      } catch (err) {
        ctx.failSource(board.url, `Agent run failed: ${/** @type {Error} */ (err).message}`, board.company);
        ctx.emit("agent", { company: board.company, url: board.url, state: "failed" });
      }
    }),
  );
  return found;
}

/**
 * Opens each candidate posting and extracts its fields.
 * @param {Candidate[]} candidates
 * @param {RunContext} ctx
 * @returns {Promise<ExtractedPage[]>}
 */
export async function readPostings(candidates, ctx) {
  // Most authoritative and most wanted first, so the page budget is spent well.
  const order = [...candidates].sort(
    (a, b) => (b.foundBy === "target" ? 1 : 0) - (a.foundBy === "target" ? 1 : 0) || b.source.authority - a.source.authority,
  );
  const chosen = order.slice(0, ctx.config.maxDetailPages);
  if (order.length > chosen.length) {
    ctx.emit("log", { stage: "extraction", message: `Opening the top ${chosen.length} of ${order.length} candidates (MAX_DETAIL_PAGES)` });
  }

  const { results, errors } = await ctx.client.fetchPages(
    chosen.map((c) => c.url),
    { links: true, usage: ctx.usage, signal: ctx.signal },
  );
  const retrievedAt = new Date().toISOString();
  /** @type {ExtractedPage[]} */
  const pages = [];
  /** @type {Candidate[]} */
  const needAgent = [];

  for (const e of errors) {
    const c = chosen.find((x) => x.url === e.url);
    ctx.failSource(e.url, explainFetchError(e.error), c?.targetCompany ?? undefined);
  }

  for (const r of results) {
    const c = chosen.find((x) => x.url === r.url || x.url === r.final_url);
    if (!c) continue;
    const text = r.text ?? "";
    if (text.length < 250) {
      needAgent.push(c);
      continue;
    }
    const fields = extractFields({
      text,
      pageTitle: r.title ?? "",
      searchTitle: c.searchTitle,
      platform: c.source.platform,
      companyHint: c.source.companyHint ?? c.targetCompany,
      publishedDate: r.published_date ?? null,
    });
    applyAgentFields(fields, c);
    // Job platforms are for discovery. If the page links to the employer's own
    // listing, follow it so the authoritative record can be used.
    const employerLinks =
      c.source.sourceType === "job_platform"
        ? (r.links ?? []).filter((l) => {
            const s = classifySource(l);
            return s && s.isPosting && (s.sourceType === "employer_ats" || s.sourceType === "official_career_site");
          }).slice(0, 2)
        : [];
    pages.push({ candidate: c, finalUrl: r.final_url ?? r.url, fields, retrievedAt, viaAgent: false, employerLinks });
  }

  // Follow-through from job platforms to employer listings (one Fetch batch).
  const follow = pages.flatMap((p) => p.employerLinks.map((url) => ({ url, from: p })));
  if (follow.length) {
    const fr = await ctx.client.fetchPages(follow.slice(0, 10).map((f) => f.url), { usage: ctx.usage, signal: ctx.signal });
    for (const r of fr.results) {
      const f = follow.find((x) => x.url === r.url || x.url === r.final_url);
      const source = f && classifySource(r.url);
      if (!f || !source || (r.text ?? "").length < 250) continue;
      const fields = extractFields({ text: r.text ?? "", pageTitle: r.title ?? "", searchTitle: f.from.fields.title ?? "", platform: source.platform, companyHint: source.companyHint ?? f.from.fields.company, publishedDate: r.published_date ?? null });
      pages.push({
        candidate: { ...f.from.candidate, url: r.url, source, query: `linked from ${f.from.candidate.url}` },
        finalUrl: r.final_url ?? r.url,
        fields: { ...fields, company: fields.company ?? f.from.fields.company, title: fields.title ?? f.from.fields.title },
        retrievedAt: new Date().toISOString(),
        viaAgent: false,
        employerLinks: [f.from.candidate.url],
      });
    }
    for (const e of fr.errors) ctx.failSource(e.url, explainFetchError(e.error));
  }

  // Pages that render only with scripts: read them with TinyAgent while budget lasts.
  for (const c of needAgent) {
    if (ctx.agentBudget() <= 0) {
      ctx.failSource(c.url, "Page had no readable text and the agent budget is used up", c.targetCompany ?? undefined);
      continue;
    }
    ctx.spendAgent();
    ctx.emit("agent", { company: c.targetCompany ?? c.source.domain, url: c.url, state: "started" });
    try {
      const outcome = await ctx.client.runAgent({ url: c.url, goal: DETAIL_GOAL }, { usage: ctx.usage, signal: ctx.signal });
      const d = parseAgentJson(outcome.result);
      if (outcome.status !== "COMPLETED" || !d) {
        ctx.failSource(c.url, `Agent could not read the page (${outcome.status.toLowerCase()})`, c.targetCompany ?? undefined);
        continue;
      }
      const reqText = `${d.requirements ?? ""}\n${(d.responsibilities ?? []).join("\n")}`;
      const fields = extractFields({ text: reqText, pageTitle: d.title ?? "", searchTitle: c.searchTitle, platform: c.source.platform, companyHint: c.targetCompany });
      /** @param {any} v */
      const s = (v) => (typeof v === "string" && v.trim() && v.trim().toLowerCase() !== "null" ? v.trim() : null);
      pages.push({
        candidate: c,
        finalUrl: c.url,
        retrievedAt: new Date().toISOString(),
        viaAgent: true,
        employerLinks: [],
        fields: {
          ...fields,
          title: s(d.title) ?? fields.title,
          company: s(d.company) ?? fields.company,
          locationText: s(d.location),
          workModeText: s(d.work_mode),
          durationText: s(d.duration),
          stipendText: s(d.stipend),
          deadlineText: s(d.deadline),
          postedText: s(d.posted),
          eligibility: Array.isArray(d.eligibility) ? d.eligibility.filter((x) => typeof x === "string").slice(0, 4) : [],
          responsibilities: Array.isArray(d.responsibilities) ? d.responsibilities.filter((x) => typeof x === "string").slice(0, 4) : [],
          closedSignal: d.is_closed === true ? "Agent reported the posting as closed" : null,
        },
      });
      ctx.emit("agent", { company: c.targetCompany ?? c.source.domain, url: c.url, state: "done", message: "Posting read" });
    } catch (err) {
      ctx.failSource(c.url, `Agent run failed: ${/** @type {Error} */ (err).message}`, c.targetCompany ?? undefined);
    }
  }
  return pages;
}

/** Values the board agent saw on the listing fill gaps the detail page left. @param {PostingFields} f @param {Candidate} c */
function applyAgentFields(f, c) {
  if (!c.agentFields) return;
  f.locationText ??= c.agentFields.location ?? null;
  f.deadlineText ??= c.agentFields.deadline ?? null;
  f.postedText ??= c.agentFields.posted ?? null;
}
