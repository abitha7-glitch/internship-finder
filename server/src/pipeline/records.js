// @ts-check
// Builds the output record (the schema from the bounty brief) from one read page.
import { createHash } from "node:crypto";
import { normaliseDeadline, normaliseLocations, normaliseWorkMode, toIsoDate, durationMonths, stipendMonthlyInr } from "./normalize.js";
import { looksLikeInternship } from "../knowledge/roles.js";

/**
 * @typedef {ReturnType<typeof toPosting>} Posting
 */

/**
 * @param {import("./extraction.js").ExtractedPage} page
 * @param {import("./profile.js").SearchRequest} req
 * @param {Date} now
 */
export function toPosting(page, req, now) {
  const f = page.fields;
  const c = page.candidate;
  const deadline = normaliseDeadline(f.deadlineText, now);
  const locations = normaliseLocations(f.locationText);
  const workMode = normaliseWorkMode(f.workModeText ?? (locations.includes("Remote") ? "remote" : null));
  const title = f.title ?? c.searchTitle ?? "Untitled posting";
  const company = f.company ?? c.source.companyHint ?? c.targetCompany ?? c.source.domain;

  return {
    id: createHash("sha1").update(page.finalUrl).digest("hex").slice(0, 12),
    search_mode: req.mode,
    company,
    role_title: title,
    is_internship: looksLikeInternship(title),
    source_type: c.source.sourceType,
    source_platform: c.source.platform,
    source_url: page.finalUrl,
    source_domain: c.source.domain,
    authority: c.source.authority,
    location: locations.length ? locations.join("; ") : "not stated",
    locations,
    work_mode: workMode,
    duration: f.durationText ?? "not stated",
    duration_months: durationMonths(f.durationText),
    stipend: f.stipendText ?? "not stated",
    stipend_monthly_inr: stipendMonthlyInr(f.stipendText),
    eligibility: f.eligibility.length ? f.eligibility : ["not stated"],
    skills_required: f.skills,
    responsibilities: f.responsibilities,
    deadline,
    deadline_as_written: f.deadlineText,
    posted_date: toIsoDate(f.postedText, now) ?? "not stated",
    apply_url: page.finalUrl,
    preferred_source: page.finalUrl,
    all_source_urls: /** @type {string[]} */ ([]),
    alias_urls: page.employerLinks,
    retrieved_at: page.retrievedAt,
    found_by: c.foundBy,
    target_company: c.targetCompany,
    via_agent: page.viaAgent,
    closed_signal: f.closedSignal,
    // Filled by ranking and verification.
    match_score: 0,
    match_rationale: "",
    matched_skills: /** @type {string[]} */ ([]),
    related_skills: /** @type {string[]} */ ([]),
    missing_skills: /** @type {string[]} */ ([]),
    score_breakdown: /** @type {Record<string, number>} */ ({}),
    flags: /** @type {string[]} */ ([]),
    status: /** @type {"open" | "closed" | "unverified"} */ ("unverified"),
    status_reason: "Not re-checked yet",
    confidence: 0.3,
    verified_at: /** @type {string | null} */ (null),
  };
}

/**
 * Status from what the page itself says, before the verification pass.
 * @param {Posting} p @param {Date} now
 */
export function initialStatus(p, now) {
  if (p.closed_signal) {
    p.status = "closed";
    p.status_reason = `Page says: “${p.closed_signal}”`;
    p.confidence = 0.85;
  } else if (/^\d{4}-\d{2}-\d{2}$/.test(p.deadline) && p.deadline < now.toISOString().slice(0, 10)) {
    p.status = "closed";
    p.status_reason = `Deadline ${p.deadline} has passed`;
    p.confidence = 0.9;
  }
  return p;
}
