// @ts-check
// Stage 1: input and profile. Validates what the student typed and turns it
// into one typed request object that every later stage reads.
import { parseSkillList, extractSkills } from "../knowledge/skills.js";

/**
 * @typedef {"discover" | "target" | "hybrid"} SearchMode
 * @typedef {{ name: string, url: string | null }} TargetCompany
 * @typedef {{
 *   mode: SearchMode,
 *   skills: string[],
 *   resumeSkills: string[],
 *   roles: string[],
 *   degree: string,
 *   gradYear: number | null,
 *   companies: TargetCompany[],
 *   preferences: {
 *     location: string,
 *     workMode: "any" | "remote" | "hybrid" | "onsite",
 *     minDurationMonths: number | null,
 *     minStipendMonthly: number | null,
 *     domains: string[],
 *   },
 * }} SearchRequest
 */

const MODES = new Set(["discover", "target", "hybrid"]);
const WORK_MODES = new Set(["any", "remote", "hybrid", "onsite"]);

/** @param {unknown} v */
const str = (v) => (typeof v === "string" ? v.trim() : "");

/** @param {unknown} v */
function list(v) {
  if (Array.isArray(v)) return v.map(str).filter(Boolean);
  return str(v)
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** @param {unknown} v */
function numOrNull(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * Accepts "Stripe", "https://stripe.com/jobs" or "Stripe https://stripe.com/jobs".
 * @param {string} line
 * @returns {TargetCompany | null}
 */
export function parseCompanyLine(line) {
  const urlMatch = line.match(/https?:\/\/\S+/i);
  const url = urlMatch ? urlMatch[0].replace(/[),.]+$/, "") : null;
  let name = line.replace(urlMatch?.[0] ?? "", "").replace(/[-–|:]+\s*$/, "").trim();
  if (!name && url) {
    try {
      const host = new URL(url).hostname.replace(/^(www|careers?|jobs)\./, "");
      name = host.split(".")[0];
      name = name.charAt(0).toUpperCase() + name.slice(1);
    } catch {
      return null;
    }
  }
  if (!name) return null;
  return { name, url };
}

/**
 * @param {any} body raw JSON from the browser
 * @returns {{ ok: true, request: SearchRequest } | { ok: false, errors: string[] }}
 */
export function buildRequest(body) {
  /** @type {string[]} */
  const errors = [];
  const mode = str(body?.mode).toLowerCase() || "hybrid";
  if (!MODES.has(mode)) errors.push("Search mode must be discover, target or hybrid.");

  const skills = parseSkillList(list(body?.skills));
  // Only job-relevant skills are taken from the resume. The text itself is not stored.
  const resumeSkills = extractSkills(str(body?.resumeText)).filter((s) => !skills.includes(s));
  const roles = list(body?.roles);
  if (skills.length + resumeSkills.length === 0) errors.push("Add at least one skill, or paste resume text that lists your skills.");
  if (roles.length === 0) errors.push("Add at least one preferred role, for example “Software engineering intern”.");

  const gradYearRaw = numOrNull(body?.gradYear);
  const gradYear = gradYearRaw && gradYearRaw >= 2000 && gradYearRaw <= 2100 ? Math.round(gradYearRaw) : null;

  const companies = list(body?.companies)
    .map(parseCompanyLine)
    .filter((c) => c !== null)
    .slice(0, 12);
  // Hybrid without companies is allowed: it simply behaves like broad discovery.
  if (mode === "target" && companies.length === 0) {
    errors.push("My target companies mode needs at least one company name or careers URL.");
  }

  const p = body?.preferences ?? {};
  const workMode = str(p.workMode).toLowerCase() || "any";

  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    request: {
      mode: /** @type {SearchMode} */ (mode),
      skills,
      resumeSkills,
      roles: roles.slice(0, 4),
      degree: str(body?.degree),
      gradYear,
      companies: /** @type {TargetCompany[]} */ (companies),
      preferences: {
        location: str(p.location),
        workMode: /** @type {any} */ (WORK_MODES.has(workMode) ? workMode : "any"),
        minDurationMonths: numOrNull(p.minDurationMonths),
        minStipendMonthly: numOrNull(p.minStipendMonthly),
        domains: list(p.domains).slice(0, 6),
      },
    },
  };
}

/** All skills the student has, from the form and the resume. @param {SearchRequest} r */
export const allSkills = (r) => [...r.skills, ...r.resumeSkills];
