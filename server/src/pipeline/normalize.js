// @ts-check
// Stage 4: normalisation and de-duplication. Dates become ISO, places get one
// spelling, money becomes a comparable number, and cross-posted roles merge
// into one record that keeps every link.
import { squash } from "./discovery.js";

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** @param {number} y @param {number} m 1-12 @param {number} d */
function iso(y, m, d) {
  if (y < 100) y += 2000;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 10);
}

/** @param {string} word */
function monthIndex(word) {
  const i = MONTHS.indexOf(word.slice(0, 3).toLowerCase());
  return i === -1 ? null : i + 1;
}

/**
 * Parses the date formats seen on Indian and global job pages into YYYY-MM-DD.
 * Numeric dates are read day-first (15/01/2027), as Indian sites write them.
 * @param {string | null | undefined} text
 * @param {Date} [now] needed for "3 days ago"
 * @returns {string | null}
 */
export function toIsoDate(text, now = new Date()) {
  if (!text) return null;
  const s = text.trim().replace(/(\d)(st|nd|rd|th)\b/gi, "$1").replace(/,/g, " ").replace(/\s+/g, " ");
  let m = s.match(/\b(\d{4})-(\d{2})-(\d{2})/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = s.match(/\b(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})\b/);
  if (m) return iso(+m[3], +m[2], +m[1]);
  m = s.match(/\b(\d{1,2})[\s\-]+([A-Za-z]{3,9})\.?[\s\-']+(\d{2,4})\b/);
  if (m && monthIndex(m[2])) return iso(+m[3], /** @type {number} */ (monthIndex(m[2])), +m[1]);
  m = s.match(/\b([A-Za-z]{3,9})\.?\s+(\d{1,2})\s+(\d{4})\b/);
  if (m && monthIndex(m[1])) return iso(+m[3], /** @type {number} */ (monthIndex(m[1])), +m[2]);
  const day = 86_400_000;
  if (/\b(today|just now|hours? ago|minutes? ago)\b/i.test(s)) return now.toISOString().slice(0, 10);
  if (/\byesterday\b/i.test(s)) return new Date(now.getTime() - day).toISOString().slice(0, 10);
  m = s.match(/\b(\d+)\+?\s*(day|week|month)s?\s+ago\b/i);
  if (m) {
    const mult = { day: 1, week: 7, month: 30 }[/** @type {"day"|"week"|"month"} */ (m[2].toLowerCase())];
    return new Date(now.getTime() - +m[1] * mult * day).toISOString().slice(0, 10);
  }
  return null;
}

/** @param {string | null} text @param {Date} now */
export function normaliseDeadline(text, now) {
  if (!text) return "not stated";
  if (text === "rolling") return "rolling";
  return toIsoDate(text, now) ?? "not stated";
}

const PLACE_ALIASES = {
  bangalore: "Bengaluru",
  bengaluru: "Bengaluru",
  gurgaon: "Gurugram",
  gurugram: "Gurugram",
  bombay: "Mumbai",
  mumbai: "Mumbai",
  madras: "Chennai",
  chennai: "Chennai",
  "new delhi": "New Delhi",
  delhi: "New Delhi",
  "delhi ncr": "Delhi NCR",
  ncr: "Delhi NCR",
  trivandrum: "Thiruvananthapuram",
  thiruvananthapuram: "Thiruvananthapuram",
  mysore: "Mysuru",
  mysuru: "Mysuru",
  calcutta: "Kolkata",
  kolkata: "Kolkata",
  "work from home": "Remote",
  wfh: "Remote",
  remote: "Remote",
  anywhere: "Remote",
};

const INDIAN_PLACES = /\b(Bengaluru|Chennai|Hyderabad|Pune|Mumbai|New Delhi|Delhi NCR|Gurugram|Noida|Kolkata|Ahmedabad|Kochi|Coimbatore|Vellore|Jaipur|Indore|Chandigarh|Thiruvananthapuram|Mysuru|Bhubaneswar|Nagpur|India)\b/;

/**
 * "Bangalore, Karnataka, India; Remote" -> ["Bengaluru, India", "Remote"]
 * @param {string | null} text
 * @returns {string[]}
 */
export function normaliseLocations(text) {
  if (!text) return [];
  const parts = text
    .split(/\s*(?:;|\||\/|\bor\b|\band\b|·|•)\s*/i)
    .map((p) => p.trim())
    .filter((p) => p && p.length < 80);
  const out = [];
  for (const part of parts) {
    const first = part.split(",")[0].trim();
    const key = first.toLowerCase().replace(/[()]/g, "").trim();
    const city = /** @type {Record<string, string>} */ (PLACE_ALIASES)[key] ?? first.replace(/\b\w/g, (c) => c.toUpperCase());
    let label = city;
    if (city !== "Remote" && INDIAN_PLACES.test(city) && city !== "India") label = `${city}, India`;
    else if (city !== "Remote" && part.includes(",")) label = `${city}, ${part.split(",").pop()?.trim()}`;
    if (!out.includes(label)) out.push(label);
  }
  return out.slice(0, 6);
}

/** @param {string | null} text @returns {"remote" | "hybrid" | "onsite" | "not stated"} */
export function normaliseWorkMode(text) {
  if (!text) return "not stated";
  if (/hybrid/i.test(text)) return "hybrid";
  if (/remote/i.test(text)) return "remote";
  if (/on-?site/i.test(text)) return "onsite";
  return "not stated";
}

/** "8-12 weeks" -> 1.8 (shortest stated length, in months). @param {string | null} text */
export function durationMonths(text) {
  if (!text) return null;
  const m = text.match(/(\d{1,2})(?:\s*(?:-|–|to)\s*(\d{1,2}))?\s*(month|week)/i);
  if (!m) return null;
  const n = +m[1];
  return /week/i.test(m[3]) ? Math.round((n / 4.33) * 10) / 10 : n;
}

/**
 * Monthly amount in INR, used only for comparing against the student's minimum.
 * Other currencies return null, so they are neither rewarded nor penalised.
 * @param {string | null} text
 */
export function stipendMonthlyInr(text) {
  if (!text) return null;
  if (/unpaid/i.test(text)) return 0;
  if (!/₹|rs\.?|inr|lpa|lakh/i.test(text)) return null;
  const m = text.replace(/,/g, "").match(/(\d+(?:\.\d+)?)\s*(k|lakhs?|l|lpa)?/i);
  if (!m) return null;
  let amount = +m[1];
  const unit = (m[2] ?? "").toLowerCase();
  if (unit === "k") amount *= 1000;
  if (unit.startsWith("lakh") || unit === "l" || unit === "lpa") amount *= 100_000;
  if (/year|annum|lpa|p\.a/i.test(text)) amount /= 12;
  else if (/week/i.test(text)) amount *= 4.33;
  else if (/hour|hr/i.test(text)) amount *= 160;
  return Math.round(amount);
}

/**
 * Title without the location or season noise, for duplicate detection.
 * "Software Engineer Intern (Bengaluru) - Summer 2027" -> "softwareengineerintern"
 * @param {string} title
 */
export function titleKey(title) {
  return squash(
    title
      .replace(/\(.*?\)/g, " ")
      .replace(/\s[-–|,]\s.*$/, " ")
      .replace(/\b(19|20)\d{2}\b/g, " ")
      .replace(/\b(summer|winter|spring|fall|autumn|remote|hybrid|on-?site)\b/gi, " "),
  );
}

/**
 * @template {{ company: string, role_title: string, authority: number, all_source_urls: string[],
 *   locations: string[], skills_required: string[], alias_urls?: string[], source_url: string }} T
 * @param {T[]} postings
 * @returns {T[]}
 */
export function dedupe(postings) {
  /** @type {Map<string, T[]>} */
  const groups = new Map();
  /** @type {Map<string, string>} url -> group key, so a platform post that links to the employer joins it */
  const urlToKey = new Map();
  for (const p of postings) {
    let key = `${squash(p.company)}|${titleKey(p.role_title)}`;
    for (const u of [p.source_url, ...(p.alias_urls ?? [])]) {
      const k = urlToKey.get(u);
      if (k) key = k;
    }
    const g = groups.get(key) ?? [];
    g.push(p);
    groups.set(key, g);
    for (const u of [p.source_url, ...(p.alias_urls ?? [])]) urlToKey.set(u, key);
  }
  const merged = [];
  for (const group of groups.values()) {
    group.sort((a, b) => b.authority - a.authority);
    const best = { ...group[0] };
    for (const other of group.slice(1)) {
      for (const [k, v] of Object.entries(other)) {
        const cur = /** @type {any} */ (best)[k];
        if ((cur === null || cur === "not stated" || (Array.isArray(cur) && cur.length === 0)) && v !== null && v !== "not stated") {
          /** @type {any} */ (best)[k] = v;
        }
      }
    }
    best.all_source_urls = [...new Set(group.flatMap((p) => [p.source_url, ...p.all_source_urls]))];
    best.locations = [...new Set(group.flatMap((p) => p.locations))];
    best.skills_required = [...new Set(group.flatMap((p) => p.skills_required))];
    merged.push(best);
  }
  return merged;
}
