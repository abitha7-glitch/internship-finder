// @ts-check
// Stage 5: matching and ranking. Every point of the 0-100 score comes from a
// named component, so the rationale shown to the student is the real reason.
import { relatedSkills, SKILLS } from "../knowledge/skills.js";
import { roleFit } from "../knowledge/roles.js";
import { allSkills } from "./profile.js";
import { squash } from "./discovery.js";

/**
 * @typedef {import("./records.js").Posting} Posting
 * @typedef {import("./profile.js").SearchRequest} SearchRequest
 */

export const WEIGHTS = Object.freeze({ skills: 45, role: 20, eligibility: 15, preferences: 15, status: 5 });

/**
 * Splits the posting's required skills into ones the student has, ones they
 * have something close to, and ones they lack.
 * @param {string[]} required
 * @param {string[]} have
 */
export function compareSkills(required, have) {
  const mine = new Set(have.map((s) => s.toLowerCase()));
  const matched = [];
  const related = [];
  const missing = [];
  for (const r of required) {
    if (mine.has(r.toLowerCase())) matched.push(r);
    else if (
      relatedSkills(r).some((x) => mine.has(x.toLowerCase())) ||
      SKILLS.some((s) => mine.has(s.name.toLowerCase()) && (s.related ?? []).includes(r))
    )
      related.push(r);
    else missing.push(r);
  }
  return { matched, related, missing };
}

/** @param {string} degree */
function degreeLevel(degree) {
  if (/\b(ph\.?d|doctor)/i.test(degree)) return "phd";
  if (/\b(m\.?\s?tech|m\.?e\b|master|m\.?sc|mca|mba|m\.?s\b)/i.test(degree)) return "master";
  if (/\b(b\.?\s?tech|b\.?e\b|bachelor|b\.?sc|bca|b\.?s\b|undergrad)/i.test(degree)) return "bachelor";
  return null;
}

/**
 * Reads the eligibility sentences against the student's degree and year.
 * Unknown stays unknown: it is neither a pass nor a fail.
 * @param {string[]} eligibility
 * @param {SearchRequest} req
 * @returns {{ points: number, note: string, mismatch: boolean }}
 */
export function eligibilityFit(eligibility, req) {
  const text = eligibility.filter((e) => e !== "not stated").join(" ");
  const max = WEIGHTS.eligibility;
  if (!text) return { points: Math.round(max * 0.75), note: "No eligibility rules stated", mismatch: false };

  const years = [...text.matchAll(/\b(20[2-3]\d)\b/g)].map((m) => +m[1]);
  const yearContext = /(batch|class of|graduat|pass[- ]?out|passing out|expected)/i.test(text);
  if (req.gradYear && years.length && yearContext) {
    const ranges = text.match(/\b(20[2-3]\d)\s*(?:-|–|to|or)\s*(20[2-3]\d)\b/);
    const ok = ranges ? req.gradYear >= +ranges[1] && req.gradYear <= +ranges[2] : years.includes(req.gradYear);
    return ok
      ? { points: max, note: `Open to ${req.gradYear} graduates`, mismatch: false }
      : { points: 0, note: `Asks for ${[...new Set(years)].join("/")} graduates; you graduate in ${req.gradYear}`, mismatch: true };
  }
  const mine = degreeLevel(req.degree);
  const wantsPhd = /\b(ph\.?d|doctoral)\b/i.test(text) && !/\b(bachelor|undergrad|b\.?\s?tech)/i.test(text);
  const wantsMaster = /\b(master'?s|m\.?\s?tech|mba)\b/i.test(text) && !/\b(bachelor|undergrad|b\.?\s?tech|b\.?e\b)/i.test(text);
  if (mine === "bachelor" && (wantsPhd || wantsMaster)) {
    return { points: 3, note: `Asks for a ${wantsPhd ? "PhD" : "master's"} student`, mismatch: true };
  }
  return { points: Math.round(max * 0.9), note: "Eligibility wording fits your degree", mismatch: false };
}

/** @param {Posting} p @param {SearchRequest} req */
function preferenceFit(p, req) {
  const pref = req.preferences;
  const notes = [];
  let pts = 0;

  // Location (6)
  if (!pref.location) pts += 6;
  else if (p.locations.length === 0) {
    pts += 3;
  } else {
    const want = squash(pref.location);
    const hit = p.locations.some((l) => squash(l).includes(want) || want.includes(squash(l.split(",")[0])) || (l === "Remote" && /remote/i.test(pref.location)));
    if (hit) {
      pts += 6;
      notes.push(`location matches ${pref.location}`);
    } else notes.push(`outside ${pref.location}`);
  }

  // Work mode (4)
  if (pref.workMode === "any") pts += 4;
  else if (p.work_mode === "not stated") pts += 2;
  else if (p.work_mode === pref.workMode) {
    pts += 4;
    notes.push(`${p.work_mode} as you prefer`);
  } else if (pref.workMode === "remote" && p.work_mode === "hybrid") pts += 1;
  else notes.push(`${p.work_mode}, not ${pref.workMode}`);

  // Duration (3)
  if (pref.minDurationMonths === null) pts += 3;
  else if (p.duration_months === null) pts += 1.5;
  else if (p.duration_months >= pref.minDurationMonths) pts += 3;
  else notes.push(`shorter than ${pref.minDurationMonths} months`);

  // Stipend (2)
  if (pref.minStipendMonthly === null) pts += 2;
  else if (p.stipend_monthly_inr === null) pts += 1;
  else if (p.stipend_monthly_inr >= pref.minStipendMonthly) pts += 2;
  else notes.push(`stipend below ₹${pref.minStipendMonthly.toLocaleString("en-IN")}`);

  return { points: pts, notes };
}

/**
 * Scores one posting from 0 to 100 and writes the rationale.
 * @param {Posting} p
 * @param {SearchRequest} req
 */
export function scorePosting(p, req) {
  const have = allSkills(req);
  const { matched, related, missing } = compareSkills(p.skills_required, have);
  const flags = [];

  let skillPts;
  if (p.skills_required.length === 0) {
    skillPts = Math.round(WEIGHTS.skills * 0.4);
    flags.push("Posting lists no specific skills");
  } else {
    skillPts = (WEIGHTS.skills * (matched.length + 0.5 * related.length)) / p.skills_required.length;
  }

  const fit = roleFit(p.role_title, req.roles);
  const domainHit = req.preferences.domains.some((d) => new RegExp(`\\b${d.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(`${p.role_title} ${p.company} ${p.responsibilities.join(" ")}`));
  const rolePts = (WEIGHTS.role - 2) * fit + (domainHit ? 2 : 0);

  const elig = eligibilityFit(p.eligibility, req);
  if (elig.mismatch) flags.push(elig.note);
  const prefs = preferenceFit(p, req);
  const statusPts = p.status === "open" ? 5 : p.status === "unverified" ? 2 : 0;
  const preferred =
    req.mode !== "discover" &&
    (p.found_by === "target" || req.companies.some((c) => squash(p.company).includes(squash(c.name)) || squash(c.name).includes(squash(p.company))));
  if (!p.is_internship) flags.push("Title does not read as an internship");

  let total = skillPts + rolePts + elig.points + prefs.points + statusPts + (preferred ? 5 : 0);
  if (!p.is_internship) total *= 0.6;
  const score = Math.max(0, Math.min(100, Math.round(total)));

  const skillLine =
    p.skills_required.length === 0
      ? "The posting names no specific skills, so skill fit is neutral."
      : `You have ${matched.length} of ${p.skills_required.length} listed skills${matched.length ? ` (${matched.slice(0, 4).join(", ")})` : ""}${related.length ? `; close to ${related.slice(0, 3).join(", ")}` : ""}${missing.length ? `. Missing ${missing.slice(0, 4).join(", ")}` : ""}.`;
  const roleLine = fit >= 1 ? "Same kind of role as you asked for." : fit >= 0.5 ? "A neighbouring kind of role to the ones you asked for." : "Different from your preferred roles.";
  const extra = [elig.note, ...prefs.notes, preferred ? "on your target company list" : ""].filter(Boolean).join("; ");

  Object.assign(p, {
    match_score: score,
    matched_skills: matched,
    related_skills: related,
    missing_skills: missing,
    score_breakdown: {
      skills: Math.round(skillPts),
      role: Math.round(rolePts),
      eligibility: elig.points,
      preferences: Math.round(prefs.points),
      status: statusPts,
      preferred_employer: preferred ? 5 : 0,
    },
    flags,
    match_rationale: `${skillLine} ${roleLine}${extra ? ` ${extra.charAt(0).toUpperCase()}${extra.slice(1)}.` : ""}`,
  });
  return p;
}

/**
 * Ranks postings. Closed ones go last whatever their score.
 * @param {Posting[]} postings @param {SearchRequest} req
 */
export function rank(postings, req) {
  return postings
    .map((p) => scorePosting(p, req))
    .sort((a, b) => (a.status === "closed" ? 1 : 0) - (b.status === "closed" ? 1 : 0) || b.match_score - a.match_score);
}

/**
 * Skills that would unlock the most of the best-fit roles (resume gap analysis).
 * @param {Posting[]} ranked @param {number} [top]
 */
export function skillGaps(ranked, top = 10) {
  const counts = new Map();
  const best = ranked.filter((p) => p.status !== "closed").slice(0, top);
  for (const p of best) for (const s of p.missing_skills) counts.set(s, (counts.get(s) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([skill, count]) => ({ skill, count, of: best.length }));
}
