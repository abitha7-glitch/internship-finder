// @ts-check
// Stage 7 (server half): CSV, JSON and iCalendar exports of a finished run.

/** @typedef {import("./records.js").Posting} Posting */

/** Columns follow the output schema in the bounty brief. */
export const CSV_COLUMNS = [
  "search_mode", "company", "role_title", "source_type", "source_url", "location", "work_mode",
  "duration", "stipend", "eligibility", "skills_required", "deadline", "apply_url", "preferred_source",
  "all_source_urls", "retrieved_at", "match_score", "match_rationale", "matched_skills", "missing_skills",
  "status", "status_reason", "confidence",
];

/** @param {unknown} v */
function cell(v) {
  const s = Array.isArray(v) ? v.join(" | ") : v === null || v === undefined ? "" : String(v);
  // Guard against spreadsheet formula injection from page text.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** @param {Posting[]} postings */
export function toCsv(postings) {
  const rows = [CSV_COLUMNS.join(",")];
  for (const p of postings) rows.push(CSV_COLUMNS.map((c) => cell(/** @type {any} */ (p)[c])).join(","));
  return `\uFEFF${rows.join("\r\n")}\r\n`;
}

/** @param {Posting} p */
export function publicRecord(p) {
  const { authority: _a, alias_urls: _b, is_internship: _c, closed_signal: _d, ...rest } = p;
  return rest;
}

/** @param {string} s */
function icsText(s) {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Lines longer than 75 octets must be folded (RFC 5545 §3.1). @param {string} line */
function fold(line) {
  const out = [];
  let rest = line;
  while (Buffer.byteLength(rest, "utf8") > 75) {
    let cut = 75;
    while (Buffer.byteLength(rest.slice(0, cut), "utf8") > 75) cut--;
    out.push(rest.slice(0, cut));
    rest = ` ${rest.slice(cut)}`;
  }
  out.push(rest);
  return out.join("\r\n");
}

/**
 * One all-day event per dated deadline. Rolling or unstated deadlines are skipped.
 * @param {Posting[]} postings @param {Date} [now]
 */
export function toIcs(postings, now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//internship-finder//deadlines//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
  for (const p of postings) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.deadline) || p.status === "closed") continue;
    const day = p.deadline.replace(/-/g, "");
    const next = new Date(`${p.deadline}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    lines.push(
      "BEGIN:VEVENT",
      `UID:${p.id}@internship-finder`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${day}`,
      `DTEND;VALUE=DATE:${next.toISOString().slice(0, 10).replace(/-/g, "")}`,
      fold(`SUMMARY:${icsText(`Apply: ${p.role_title} at ${p.company}`)}`),
      fold(`DESCRIPTION:${icsText(`Match ${p.match_score}/100. Deadline as written: ${p.deadline_as_written ?? p.deadline}. Confirm on the official page before applying.`)}`),
      fold(`URL:${p.apply_url}`),
      "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Internship deadline tomorrow", "TRIGGER:-P1D", "END:VALARM",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return `${lines.join("\r\n")}\r\n`;
}
