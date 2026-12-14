// @ts-check
// Stage 2: discovery. TinySearch finds candidate postings and careers pages at
// run time. Nothing here names an employer: queries come from the profile.
import { classifySource, DISCOVERY_SITES } from "../knowledge/sources.js";
import { roleCore, looksLikeInternship, INTERN_TITLE_RE } from "../knowledge/roles.js";

/**
 * @typedef {import("./profile.js").SearchRequest} SearchRequest
 * @typedef {import("../knowledge/sources.js").SourceInfo} SourceInfo
 * @typedef {{ url: string, source: SourceInfo, searchTitle: string, snippet: string,
 *   foundBy: "discover" | "target", targetCompany: string | null, query: string,
 *   agentFields?: Record<string, string | null> }} Candidate
 * @typedef {{ url: string, source: SourceInfo, company: string }} Board
 * @typedef {import("./context.js").RunContext} RunContext
 */

const COUNTRY_CODES = [
  { re: /\b(india|bengaluru|bangalore|chennai|hyderabad|pune|mumbai|delhi|gurugram|gurgaon|noida|kolkata|vellore|ahmedabad|kochi|coimbatore)\b/i, code: "IN" },
  { re: /\b(usa|united states|us\b|new york|san francisco|seattle|boston|austin)\b/i, code: "US" },
  { re: /\b(uk|united kingdom|london|england)\b/i, code: "GB" },
  { re: /\bsingapore\b/i, code: "SG" },
  { re: /\b(germany|berlin|munich)\b/i, code: "DE" },
  { re: /\b(canada|toronto|vancouver)\b/i, code: "CA" },
  { re: /\b(uae|dubai|abu dhabi)\b/i, code: "AE" },
];

/** Country for search geo-targeting. Defaults to India, where this tool's users study. @param {string} location */
export function searchCountry(location) {
  for (const c of COUNTRY_CODES) if (c.re.test(location)) return c.code;
  return "IN";
}

/** Internship season a student would search for today. @param {Date} now */
export function seasonYear(now) {
  return now.getMonth() >= 5 ? now.getFullYear() + 1 : now.getFullYear();
}

/** @param {string} s */
export const squash = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Builds the broad-discovery queries for a profile.
 * @param {SearchRequest} req
 * @param {number} budget
 * @param {Date} now
 */
export function discoveryQueries(req, budget, now = new Date()) {
  const loc = req.preferences.workMode === "remote" ? "remote" : req.preferences.location;
  const [first, second] = req.roles.map(roleCore);
  const year = seasonYear(now);
  const q = (/** @type {string} */ s) => s.replace(/\s+/g, " ").trim();
  const queries = [
    ...DISCOVERY_SITES.employer_ats.map((site) => q(`${first} intern ${loc} site:${site}`)),
    q(`${first} internship ${loc} site:internshala.com`),
    q(`${first} intern ${loc} site:linkedin.com/jobs`),
    q(`${first} internship ${year} ${loc} careers apply`),
    q(`${first} intern ${loc} site:wellfound.com`),
    q(`${first} internship ${loc} site:unstop.com`),
  ];
  if (second) {
    queries.push(q(`${second} intern ${loc} site:greenhouse.io`), q(`${second} internship ${loc} site:internshala.com`));
  }
  for (const d of req.preferences.domains.slice(0, 2)) queries.push(q(`${d} ${first} internship ${loc}`));
  return [...new Set(queries)].slice(0, budget);
}

/** @param {import("./profile.js").TargetCompany} c @param {SearchRequest} req */
export function companyQuery(c, req) {
  const core = roleCore(req.roles[0] ?? "");
  return `${c.name} careers ${core} internship`.replace(/\s+/g, " ").trim();
}

/**
 * Does a search result belong to this employer? Checks the domain, the ATS board
 * slug and the title, so "acme.com/careers" and "jobs.lever.co/acme" both count.
 * @param {string} company @param {SourceInfo} source @param {string} title @param {string} url
 */
export function belongsTo(company, source, title, url) {
  const key = squash(company);
  if (key.length < 2) return false;
  return (
    squash(source.domain).includes(key) ||
    squash(source.companyHint ?? "").includes(key) ||
    squash(title).includes(key) ||
    squash(new URL(url).pathname.split("/").slice(0, 3).join("")).includes(key)
  );
}

/**
 * @param {SearchRequest} req
 * @param {RunContext} ctx
 * @returns {Promise<{ candidates: Candidate[], boards: Board[] }>}
 */
export async function discover(req, ctx) {
  /** @type {Map<string, Candidate>} */
  const candidates = new Map();
  /** @type {Map<string, Board>} */
  const boards = new Map();
  const location = searchCountry(req.preferences.location);
  const budget = ctx.config.maxSearchQueries;

  /** @param {Candidate} c */
  const addCandidate = (c) => {
    if (!candidates.has(c.url)) candidates.set(c.url, c);
  };

  // Target companies come first so the student's own list is never crowded out.
  const useTargets = req.mode !== "discover";
  const useDiscovery = req.mode !== "target";
  const targetTasks = useTargets
    ? req.companies.map(async (company) => {
        if (company.url) {
          const source = classifySource(company.url);
          if (!source) {
            ctx.failSource(company.url, "Not a careers page that can be read", company.name);
          } else if (source.isPosting) {
            addCandidate({ url: company.url, source, searchTitle: "", snippet: "", foundBy: "target", targetCompany: company.name, query: "supplied URL" });
          } else {
            boards.set(company.url, { url: company.url, source, company: company.name });
          }
        }
        const query = companyQuery(company, req);
        try {
          const results = await ctx.client.search(query, { location, usage: ctx.usage, signal: ctx.signal });
          ctx.emit("log", { stage: "discovery", message: `Searched “${query}”: ${results.length} results` });
          let foundBoard = Boolean(company.url);
          let matched = 0;
          for (const r of results) {
            const source = classifySource(r.url);
            if (!source) continue;
            const mine = belongsTo(company.name, source, r.title, r.url);
            if (source.isPosting && (mine || source.sourceType === "job_platform") && (INTERN_TITLE_RE.test(r.title) || INTERN_TITLE_RE.test(r.snippet))) {
              if (source.sourceType === "job_platform" && !squash(r.title + r.snippet).includes(squash(company.name))) continue;
              addCandidate({ url: r.url, source, searchTitle: r.title, snippet: r.snippet, foundBy: "target", targetCompany: company.name, query });
              matched++;
            } else if (!source.isPosting && mine && !foundBoard && source.sourceType !== "job_platform" && source.sourceType !== "other") {
              boards.set(r.url, { url: r.url, source, company: company.name });
              foundBoard = true;
            }
          }
          if (!foundBoard && matched === 0) {
            ctx.failSource(company.name, "No careers page or internship posting found by search", company.name);
          }
        } catch (err) {
          ctx.failSource(company.name, `Search failed: ${/** @type {Error} */ (err).message}`, company.name);
        }
      })
    : [];

  const queries = useDiscovery ? discoveryQueries(req, budget) : [];
  const discoveryTasks = queries.map(async (query) => {
    try {
      const results = await ctx.client.search(query, { location, usage: ctx.usage, signal: ctx.signal });
      let kept = 0;
      for (const r of results) {
        const source = classifySource(r.url);
        if (!source || !source.isPosting) continue;
        // A snippet is only a lead. It decides what to open, never what to report.
        const title = r.title ?? "";
        if (!looksLikeInternship(title) && !INTERN_TITLE_RE.test(r.snippet ?? "")) continue;
        addCandidate({ url: r.url, source, searchTitle: title, snippet: r.snippet ?? "", foundBy: "discover", targetCompany: null, query });
        kept++;
      }
      ctx.emit("log", { stage: "discovery", message: `Searched “${query}”: kept ${kept} of ${results.length}` });
    } catch (err) {
      ctx.failSource(`search: ${query}`, `Search failed: ${/** @type {Error} */ (err).message}`);
    }
  });

  await Promise.all([...targetTasks, ...discoveryTasks]);
  return { candidates: [...candidates.values()], boards: [...boards.values()] };
}
