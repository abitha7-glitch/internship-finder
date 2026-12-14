// @ts-check
// Stage 6: verification. The shortlist is re-opened at run time, bypassing the
// cache, and each role is labelled open, closed or unverified with a confidence.
import { CLOSED_RE, plain } from "./fields.js";
import { explainFetchError } from "./extraction.js";

/**
 * @typedef {import("./records.js").Posting} Posting
 * @typedef {import("./context.js").RunContext} RunContext
 */

/**
 * @param {Posting} p
 * @param {{ text?: string } | null} page
 * @param {string | null} error
 * @param {Date} now
 */
export function judgeStatus(p, page, error, now) {
  const today = now.toISOString().slice(0, 10);
  p.verified_at = now.toISOString();
  if (error) {
    const reason = explainFetchError(error);
    if (/not found/i.test(reason)) {
      p.status = "closed";
      p.status_reason = `Re-check: ${reason}`;
      p.confidence = 0.7;
    } else {
      p.status = "unverified";
      p.status_reason = `Re-check failed: ${reason}`;
      p.confidence = 0.3;
    }
    return p;
  }
  const text = plain((page?.text ?? "").slice(0, 8000));
  const closed = text.match(CLOSED_RE);
  if (closed) {
    p.status = "closed";
    p.status_reason = `Re-check: page says “${closed[0]}”`;
    p.confidence = 0.9;
  } else if (/^\d{4}-\d{2}-\d{2}$/.test(p.deadline) && p.deadline < today) {
    p.status = "closed";
    p.status_reason = `Deadline ${p.deadline} has passed`;
    p.confidence = 0.9;
  } else if (text.length < 250) {
    p.status = "unverified";
    p.status_reason = "Re-check loaded a near-empty page";
    p.confidence = 0.35;
  } else {
    p.status = "open";
    p.status_reason = p.authority >= 3 ? "Live on the employer's own listing" : "Live on a job platform; employer listing not confirmed";
    p.confidence = p.authority >= 3 ? 0.9 : 0.65;
  }
  return p;
}

/**
 * @param {Posting[]} ranked already ranked, best first
 * @param {RunContext} ctx
 */
export async function verifyShortlist(ranked, ctx) {
  const shortlist = ranked.filter((p) => p.status !== "closed").slice(0, ctx.config.verifyTopN);
  const rest = new Set(ranked.filter((p) => !shortlist.includes(p) && p.status !== "closed"));
  for (const p of rest) {
    p.status = "unverified";
    p.status_reason = `Not in the top ${ctx.config.verifyTopN} re-checked. Open the link to confirm.`;
    p.confidence = p.authority >= 3 ? 0.5 : 0.4;
  }
  if (shortlist.length === 0) return;

  const urls = shortlist.map((p) => p.preferred_source);
  const { results, errors } = await ctx.client.fetchPages(urls, { usage: ctx.usage, signal: ctx.signal, bypassCache: true });
  const now = new Date();
  for (const p of shortlist) {
    const page = results.find((r) => r.url === p.preferred_source || r.final_url === p.preferred_source) ?? null;
    const err = errors.find((e) => e.url === p.preferred_source)?.error ?? (page ? null : "No response for this URL");
    judgeStatus(p, page, err, now);
  }
}
