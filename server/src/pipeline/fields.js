// @ts-check
// Reads one posting's page text (Markdown from TinyFetch) and pulls out fields
// exactly as stated. Anything not found stays null; later stages show it as
// "not stated". Nothing is guessed.
import { extractSkills } from "../knowledge/skills.js";
import { looksLikeInternship } from "../knowledge/roles.js";

/**
 * @typedef {{
 *   title: string | null, company: string | null, locationText: string | null,
 *   workModeText: string | null, durationText: string | null, stipendText: string | null,
 *   deadlineText: string | null, postedText: string | null, eligibility: string[],
 *   skills: string[], responsibilities: string[], closedSignal: string | null,
 * }} PostingFields
 */

/** Removes Markdown decoration but keeps the words. @param {string} s */
export function plain(s) {
  return s
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[*_`#>]+/g, "")
    .replace(/\\([\\`*_{}[\]()#+\-.!])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** @param {string} s */
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Finds "Label: value" or "Label" followed by the value on the next line.
 * @param {string} text
 * @param {string[]} labels
 * @param {number} [maxLen]
 */
export function findLabeled(text, labels, maxLen = 140) {
  const lines = text.split(/\r?\n/);
  const re = new RegExp(`^[\\s*_#>|\\-]*(?:${labels.map(escapeRe).join("|")})[\\s*_]*[:：\\-–|]?[\\s*_|]*(.*)$`, "i");
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(re);
    if (!m) continue;
    let value = plain(m[1] ?? "").replace(/^[:\-–|]\s*/, "").replace(/\|\s*$/, "").trim();
    if (!value) {
      for (let j = i + 1; j < Math.min(lines.length, i + 3); j++) {
        const next = plain(lines[j]);
        if (next) {
          value = next;
          break;
        }
      }
    }
    if (value && value.length <= maxLen) return value;
  }
  return null;
}

const CITY_WORDS =
  /\b(Bengaluru|Bangalore|Chennai|Hyderabad|Pune|Mumbai|New Delhi|Delhi|Gurugram|Gurgaon|Noida|Kolkata|Ahmedabad|Kochi|Coimbatore|Vellore|Jaipur|Indore|Chandigarh|Thiruvananthapuram|Trivandrum|Mysuru|Mysore|Bhubaneswar|Nagpur|Singapore|London|Berlin|Dublin|Toronto|New York|San Francisco|Seattle|Austin|Boston|Dubai|Remote)\b/;

/** @param {string} text */
export function findWorkMode(text) {
  const labeled = findLabeled(text, ["Workplace type", "Work mode", "Work type", "Workplace", "Job type", "Location type"], 60);
  const source = labeled ?? text.slice(0, 4000);
  if (/\bhybrid\b/i.test(source)) return "Hybrid";
  if (/\b(fully remote|remote[- ]first|100% remote|work from home|wfh|remote)\b/i.test(source)) return "Remote";
  if (/\b(on-?site|in[- ]office|work from office|wfo)\b/i.test(source)) return "On-site";
  return null;
}

const DATE_WORDS =
  "(?:\\d{1,2}(?:st|nd|rd|th)?[\\s\\-/.]+(?:\\d{1,2}|[A-Za-z]{3,9})[\\s\\-/.,]+\\d{2,4}|[A-Za-z]{3,9}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}|\\d{4}-\\d{2}-\\d{2}|\\d{1,2}\\s+[A-Za-z]{3,9}'?\\s*\\d{2})";

/** @param {string} text */
export function findDeadline(text) {
  if (/\b(rolling basis|rolling admissions?|rolling applications?|applications are reviewed on a rolling)\b/i.test(text)) {
    const dated = matchDeadlineDate(text);
    return dated ?? "rolling";
  }
  return matchDeadlineDate(text);
}

/** @param {string} text */
function matchDeadlineDate(text) {
  const flat = plain(text);
  const re = new RegExp(
    `(?:apply by|application deadline|applications? close[sd]?(?: on)?|deadline(?: to apply)?|last date(?: to apply| of application| for applications?)?|closing date|apply before|applications? due|close[sd]? on)\\s*[:\\-–]?\\s*(${DATE_WORDS})`,
    "i",
  );
  const m = flat.match(re);
  return m ? m[1].trim() : null;
}

/** @param {string} text @param {string | null | undefined} publishedDate */
export function findPosted(text, publishedDate) {
  const flat = plain(text);
  const rel = flat.match(/\bposted\s*(?:on)?\s*:?\s*(\d+\+?\s*(?:minutes?|hours?|days?|weeks?|months?)\s+ago|today|yesterday|just now)/i);
  if (rel) return rel[1];
  const abs = flat.match(new RegExp(`\\b(?:date posted|posted on|posted|published(?: on)?)\\s*[:\\-–]?\\s*(${DATE_WORDS})`, "i"));
  if (abs) return abs[1];
  const ago = flat.match(/\b(\d+\+?\s*(?:days?|weeks?|months?)\s+ago)\b/i);
  if (ago) return ago[1];
  return publishedDate ?? null;
}

/** @param {string} text */
export function findDuration(text) {
  const labeled = findLabeled(text, ["Duration", "Internship duration", "Internship period", "Tenure", "Length of internship"], 60);
  if (labeled && /\d|month|week/i.test(labeled)) return labeled;
  const flat = plain(text);
  const m = flat.match(/\b(\d{1,2}(?:\s*(?:-|–|to)\s*\d{1,2})?)\s*(months?|weeks?)\b(?=[^.]{0,60}\b(intern|internship|program|duration)\b)|\b(?:intern(?:ship)?|duration|period|for)\b[^.]{0,40}?\b(\d{1,2}(?:\s*(?:-|–|to)\s*\d{1,2})?)\s*(months?|weeks?)\b/i);
  if (!m) return null;
  return m[1] ? `${m[1]} ${m[2]}` : `${m[4]} ${m[5]}`;
}

const MONEY = "(?:₹|rs\\.?|inr|\\$|usd|£|€|sgd)\\s?[\\d,]+(?:\\.\\d+)?\\s*(?:k|lakh|lakhs|l|lpa)?";

/** @param {string} text */
export function findStipend(text) {
  const labeled = findLabeled(text, ["Stipend", "Compensation", "Salary", "Pay", "Pay range", "CTC"], 90);
  if (labeled && (/\d/.test(labeled) || /unpaid|performance based/i.test(labeled))) return labeled;
  const flat = plain(text);
  const re = new RegExp(`${MONEY}(?:\\s*(?:-|–|to)\\s*${MONEY.replace("(?:₹|rs\\.?|inr|\\$|usd|£|€|sgd)\\s?", "(?:(?:₹|rs\\.?|inr|\\$|usd|£|€|sgd)\\s?)?")})?\\s*(?:\\/|per\\s+)?\\s*(?:month|mo|hour|hr|week|year|annum)?`, "i");
  const near = flat.match(new RegExp(`(?:stipend|compensation|salary|pay)[^.]{0,40}?(${re.source})`, "i"));
  if (near) return near[1].trim();
  if (/\bunpaid (internship|position)\b/i.test(flat)) return "Unpaid";
  return null;
}

const ELIGIBILITY_RE =
  /\b(batch|class of|graduat(e|es|ing|ion)|pursuing|enrolled|currently (a |an )?(student|enrolled|pursuing)|penultimate|final[- ]year|pre-final|b\.?\s?tech|b\.?\s?e\.?\b|m\.?\s?tech|bachelor'?s?|master'?s?|undergraduate|degree in|20[2-3]\d (pass[- ]?outs?|batch|graduates?)|cgpa|gpa|year of study|returning to (school|university)|eligib(le|ility)|work authori[sz]ation)\b/i;

/** Keeps the exact source wording of eligibility conditions. @param {string} text */
export function findEligibility(text) {
  const out = [];
  const pieces = text.split(/\r?\n|(?<=[.;])\s+(?=[A-Z])/);
  for (const raw of pieces) {
    const s = plain(raw).replace(/^(?:[-–•·]|\d+[.)])\s*/, "");
    if (s.length < 15 || s.length > 300) continue;
    if (!ELIGIBILITY_RE.test(s)) continue;
    if (/equal opportunity|regardless of|without regard|discriminat/i.test(s)) continue;
    if (!out.includes(s)) out.push(s);
    if (out.length === 4) break;
  }
  return out;
}

/** Returns the text under the first heading that matches. @param {string} text @param {RegExp} heading */
export function section(text, heading) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => {
    const p = plain(l);
    return p.length < 80 && heading.test(p) && (/^\s*(#|\*\*|__)/.test(l) || /:\s*$/.test(p) || p.split(" ").length <= 6);
  });
  if (start === -1) return "";
  const body = [];
  for (let i = start + 1; i < lines.length && body.length < 40; i++) {
    const l = lines[i];
    if (/^\s*#{1,4}\s/.test(l) && body.length > 0) break;
    body.push(l);
  }
  return body.join("\n");
}

const REQUIREMENTS_HEADING = /\b(requirements?|qualifications?|what you('|’)ll need|what we('|’)re looking for|who you are|skills( required)?|must[- ]have|you (should|will) have|about you|preferred|nice to have|eligibility)\b/i;
const RESPONSIBILITY_HEADING = /\b(responsibilit(y|ies)|what you('|’)ll do|what you will do|day[- ]to[- ]day|your role|the role|about the (role|internship)|key tasks)\b/i;

export const CLOSED_RE =
  /\b(no longer (accepting applications|available|open|active)|position (has been )?filled|(this )?(job|posting|position|role|opening|internship) (is |has )?(been )?(closed|expired|removed|filled)|applications? (are |is )?(now )?closed|job not found|page not found|the job you are looking for|this job is no longer|we('|’)re no longer hiring|expired on)\b/i;

/**
 * Pulls title and company from page titles such as
 * "Job Application for X at Y", "Y hiring X in Z | LinkedIn", "X at Y", "Y - X".
 * @param {string} pageTitle
 * @param {string | null} platform
 */
export function parseTitle(pageTitle, platform) {
  const t = plain(pageTitle).replace(/\s*[|–-]\s*(LinkedIn|Greenhouse|Lever|Indeed|Glassdoor|Wellfound|Internshala|Unstop|Naukri\.com|Careers?)\s*$/i, "");
  let m = t.match(/^Job Application for (.+?) at (.+)$/i);
  if (m) return { title: m[1].trim(), company: m[2].trim() };
  m = t.match(/^(.+?) hiring (.+?)(?: in (.+?))?$/i);
  if (m && platform === "LinkedIn") return { title: m[2].trim(), company: m[1].trim() };
  m = t.match(/^(.+?) @ (.+)$/);
  if (m) return { title: m[1].trim(), company: m[2].trim() };
  if (platform === "Lever") {
    const parts = t.split(/\s+-\s+/);
    if (parts.length >= 2) return { title: parts.slice(1).join(" - ").trim(), company: parts[0].trim() };
  }
  m = t.match(/^(.+?\b(?:intern(?:ship)?s?|trainee|apprentice|co-?op)\b.*?) at ([^|]+?)(?: in [^|]+)?$/i);
  if (m) return { title: m[1].trim(), company: m[2].trim() };
  m = t.match(/^(.+?)\s+[|–-]\s+(.+)$/);
  if (m && looksLikeInternship(m[1])) return { title: m[1].trim(), company: m[2].trim() };
  if (m && looksLikeInternship(m[2])) return { title: m[2].trim(), company: m[1].trim() };
  return { title: t || null, company: null };
}

/**
 * @param {{ text: string, pageTitle: string, searchTitle: string, platform: string | null,
 *   companyHint: string | null, publishedDate?: string | null }} page
 * @returns {PostingFields}
 */
export function extractFields(page) {
  const text = page.text ?? "";
  const fromPage = parseTitle(page.pageTitle || "", page.platform);
  const fromSearch = parseTitle(page.searchTitle || "", page.platform);
  const firstHeading = plain((text.match(/^\s*#\s+(.+)$/m) ?? [])[1] ?? "");
  const title =
    [fromPage.title, firstHeading, fromSearch.title].find((t) => t && looksLikeInternship(t)) ?? fromPage.title ?? fromSearch.title ?? null;
  const company = fromPage.company ?? fromSearch.company ?? findLabeled(text, ["Company", "Company name", "Organisation", "Organization"], 80) ?? page.companyHint;

  let locationText = findLabeled(text, ["Location", "Locations", "Job location", "Work location", "Office location", "Based in"], 120);
  if (!locationText) {
    const m = plain(text.slice(0, 2500)).match(CITY_WORDS);
    locationText = m ? m[0] : null;
  }

  const requirements = section(text, REQUIREMENTS_HEADING);
  const responsibilitiesText = section(text, RESPONSIBILITY_HEADING);
  const skillsSource = requirements || responsibilitiesText ? `${requirements}\n${responsibilitiesText}` : text;
  const responsibilities = responsibilitiesText
    .split(/\r?\n/)
    .map((l) => l.match(/^\s*(?:[-*•]|\d+\.)\s+(.+)/)?.[1])
    .filter((l) => typeof l === "string")
    .map((l) => plain(/** @type {string} */ (l)))
    .filter((l) => l.length > 8)
    .slice(0, 4);

  const closed = plain(text.slice(0, 6000)).match(CLOSED_RE);

  return {
    title,
    company,
    locationText,
    workModeText: findWorkMode(`${locationText ?? ""}\n${title ?? ""}\n${text}`),
    durationText: findDuration(text),
    stipendText: findStipend(text),
    deadlineText: findDeadline(text),
    postedText: findPosted(text, page.publishedDate),
    eligibility: findEligibility(text),
    skills: extractSkills(skillsSource),
    responsibilities,
    closedSignal: closed ? closed[0] : null,
  };
}
