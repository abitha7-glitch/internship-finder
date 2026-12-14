// @ts-check
// Runs the seven stages in order and reports progress as it goes.
import { discover } from "./discovery.js";
import { collectFromBoards, readPostings } from "./extraction.js";
import { toPosting, initialStatus } from "./records.js";
import { dedupe } from "./normalize.js";
import { rank, skillGaps } from "./ranking.js";
import { verifyShortlist } from "./verification.js";
import { publicRecord } from "./export.js";
import { SOURCE_TYPE_LABEL } from "../knowledge/sources.js";

/**
 * @typedef {import("./profile.js").SearchRequest} SearchRequest
 * @typedef {import("./context.js").RunContext} RunContext
 * @typedef {import("./records.js").Posting} Posting
 */

export const STAGES = [
  { id: "profile", label: "Read your profile" },
  { id: "discovery", label: "Find sources with TinySearch" },
  { id: "extraction", label: "Open postings with TinyFetch and TinyAgent" },
  { id: "normalise", label: "Clean up dates, places and duplicates" },
  { id: "ranking", label: "Score each role against your profile" },
  { id: "verification", label: "Re-check the shortlist is still open" },
  { id: "presentation", label: "Prepare results and exports" },
];

/**
 * Coverage by source category, so the student sees where results came from.
 * @param {Posting[]} postings
 * @param {{ source: { sourceType: string } }[]} candidates
 */
export function coverage(postings, candidates) {
  return Object.entries(SOURCE_TYPE_LABEL).map(([type, label]) => ({
    type,
    label,
    discovered: candidates.filter((c) => c.source.sourceType === type).length,
    results: postings.filter((p) => p.source_type === type).length,
  }));
}

/**
 * @param {SearchRequest} req
 * @param {RunContext} ctx
 */
export async function runSearch(req, ctx) {
  const now = new Date();
  /** @param {string} id @param {"running" | "done" | "failed"} state @param {string} [summary] */
  const stage = (id, state, summary) => ctx.emit("stage", { id, state, summary });

  stage("profile", "done", `${req.skills.length + req.resumeSkills.length} skills, ${req.roles.length} roles, mode: ${req.mode}`);

  stage("discovery", "running");
  const { candidates, boards } = await discover(req, ctx);
  stage("discovery", "done", `${candidates.length} candidate postings, ${boards.length} careers pages`);

  stage("extraction", "running");
  const fromBoards = boards.length ? await collectFromBoards(boards, req, ctx) : [];
  const seen = new Set(candidates.map((c) => c.url));
  const allCandidates = [...candidates, ...fromBoards.filter((c) => !seen.has(c.url))];
  const pages = allCandidates.length ? await readPostings(allCandidates, ctx) : [];
  stage("extraction", "done", `${pages.length} postings read`);

  stage("normalise", "running");
  const raw = pages.map((p) => initialStatus(toPosting(p, req, now), now));
  const internshipsOnly = raw.filter((p) => p.is_internship);
  const dropped = raw.length - internshipsOnly.length;
  const postings = dedupe(internshipsOnly);
  stage(
    "normalise",
    "done",
    `${postings.length} distinct roles${raw.length - dropped - postings.length > 0 ? `, ${internshipsOnly.length - postings.length} duplicates merged` : ""}${dropped ? `, ${dropped} non-internship pages dropped` : ""}`,
  );

  stage("ranking", "running");
  let ranked = rank(postings, req);
  ctx.emit("partial", { results: ranked.map(publicRecord) });
  stage("ranking", "done", ranked.length ? `Top match ${ranked[0].match_score}/100` : "Nothing to rank");

  stage("verification", "running");
  await verifyShortlist(ranked, ctx);
  ranked = rank(ranked, req);
  const open = ranked.filter((p) => p.status === "open").length;
  stage("verification", "done", `${open} confirmed open, ${ranked.filter((p) => p.status === "closed").length} closed`);

  stage("presentation", "done");
  return {
    postings: ranked,
    coverage: coverage(ranked, allCandidates),
    gaps: skillGaps(ranked),
    failures: ctx.failures,
    usage: ctx.usage.toJSON(),
    emptyReason: ranked.length
      ? null
      : explainEmpty(req, allCandidates.length, pages.length, ctx.failures.length),
  };
}

/** A clear explanation when nothing suitable was found. */
function explainEmpty(/** @type {SearchRequest} */ req, /** @type {number} */ found, /** @type {number} */ read, /** @type {number} */ failed) {
  if (found === 0) {
    return req.mode === "target"
      ? "Search found no internship postings or careers pages for these companies. Try adding their careers page URLs, or switch to Hybrid."
      : "Search returned no internship postings for these roles and location. Try a broader role (for example “software engineering”) or a wider location.";
  }
  if (read === 0) return `Found ${found} possible postings but none could be read (${failed} source failures, listed below).`;
  return "The pages that were read were not internships, so nothing was ranked. Try other roles or add target companies.";
}
