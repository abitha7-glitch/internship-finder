// @ts-check
/**
 * Source classification. These are kinds of hiring websites (applicant tracking
 * systems and job platforms), not a list of companies: which employers show up
 * is decided at run time by TinySearch.
 */

/**
 * @typedef {"official_career_site" | "employer_ats" | "job_platform" | "other"} SourceType
 * @typedef {{ sourceType: SourceType, domain: string, platform: string | null,
 *   companyHint: string | null, isPosting: boolean, authority: number }} SourceInfo
 */

/** Applicant tracking systems. `slug` pulls the employer's board name from the URL. */
export const ATS = [
  { name: "Greenhouse", host: /(^|\.)greenhouse\.io$/, posting: /\/jobs\/\d+/, slug: (/** @type {URL} */ u) => seg(u, 0) },
  { name: "Lever", host: /^jobs\.(eu\.)?lever\.co$/, posting: /^\/[^/]+\/[0-9a-f-]{20,}/, slug: (u) => seg(u, 0) },
  { name: "Ashby", host: /^jobs\.ashbyhq\.com$/, posting: /^\/[^/]+\/[0-9a-f-]{20,}/, slug: (u) => seg(u, 0) },
  { name: "Workday", host: /\.myworkdayjobs\.com$/, posting: /\/job\//, slug: (u) => u.hostname.split(".")[0] },
  { name: "SmartRecruiters", host: /^(jobs|careers)\.smartrecruiters\.com$/, posting: /^\/[^/]+\/\d+/, slug: (u) => seg(u, 0) },
  { name: "Workable", host: /^apply\.workable\.com$/, posting: /\/j\//, slug: (u) => seg(u, 0) },
  { name: "iCIMS", host: /\.icims\.com$/, posting: /\/jobs\/\d+/, slug: (u) => u.hostname.split(".")[0].replace(/^careers-/, "") },
  { name: "Jobvite", host: /^jobs\.jobvite\.com$/, posting: /\/job\//, slug: (u) => seg(u, 0) },
  { name: "Recruitee", host: /\.recruitee\.com$/, posting: /^\/o\//, slug: (u) => u.hostname.split(".")[0] },
  { name: "BambooHR", host: /\.bamboohr\.com$/, posting: /\/careers\/\d+/, slug: (u) => u.hostname.split(".")[0] },
  { name: "Teamtailor", host: /\.teamtailor\.com$/, posting: /\/jobs\/\d+/, slug: (u) => u.hostname.split(".")[0] },
  { name: "Darwinbox", host: /\.darwinbox\.in$/, posting: /jobdetails|careers\/.+\/\w+/i, slug: (u) => u.hostname.split(".")[0] },
  { name: "Keka", host: /\.keka\.com$/, posting: /jobdetails\/\d+/, slug: (u) => u.hostname.split(".")[0] },
  { name: "Zoho Recruit", host: /\.zohorecruit\.(com|in)$/, posting: /\/jobs\/.+\/\d+/, slug: (u) => u.hostname.split(".")[0] },
  { name: "Oracle Recruiting", host: /\.oraclecloud\.com$/, posting: /\/job\/\d+/, slug: () => null },
  { name: "SuccessFactors", host: /successfactors\.(com|eu)$/, posting: /career_job_req_id|\/job\//, slug: () => null },
];

/** Established job and internship platforms, used for discovery. */
export const PLATFORMS = [
  { name: "LinkedIn", host: /(^|\.)linkedin\.com$/, posting: /^\/jobs\/view\// },
  { name: "Internshala", host: /(^|\.)internshala\.com$/, posting: /^\/(internship|job)\/detail\// },
  { name: "Indeed", host: /(^|\.)indeed\.com$/, posting: /viewjob|\/rc\/clk|\/job\// },
  { name: "Naukri", host: /(^|\.)naukri\.com$/, posting: /^\/job-listings-/ },
  { name: "Wellfound", host: /(^|\.)(wellfound|angel)\.(com|co)$/, posting: /^\/jobs\/\d+|\/l\/|\/company\/[^/]+\/jobs\/\d+/ },
  { name: "Unstop", host: /(^|\.)unstop\.com$/, posting: /^\/(internships|jobs)\/[^/]+-\d+/ },
  { name: "Glassdoor", host: /(^|\.)glassdoor\.(com|co\.in)$/, posting: /job-listing|\/Job\// },
  { name: "Foundit", host: /(^|\.)foundit\.in$/, posting: /\/job\// },
  { name: "Instahyre", host: /(^|\.)instahyre\.com$/, posting: /\/job-\d+/ },
  { name: "Cutshort", host: /(^|\.)cutshort\.io$/, posting: /^\/job\// },
  { name: "Y Combinator", host: /^(www\.)?(ycombinator|workatastartup)\.com$/, posting: /\/jobs\/\w+/ },
];

// Pages that talk about internships rather than offer one.
const NOT_A_SOURCE = /(\/blog\/|\/news\/|\/article|\/stories\/|wikipedia\.org|youtube\.com|reddit\.com|quora\.com|medium\.com|geeksforgeeks\.org|\/salaries|\/interview|\/reviews?\/)/i;

/** @param {URL} u @param {number} i */
function seg(u, i) {
  return u.pathname.split("/").filter(Boolean)[i] ?? null;
}

/** @param {string} url */
export function domainOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** "acme-labs" -> "Acme Labs". Only a fallback when the page does not state the name. */
export function prettifySlug(slug) {
  if (!slug) return null;
  return decodeURIComponent(slug)
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Classifies where a URL lives and how much its word counts.
 * @param {string} rawUrl
 * @returns {SourceInfo | null} null when the URL is not a usable source
 */
export function classifySource(rawUrl) {
  let u;
  try {
    u = new URL(rawUrl);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol)) return null;
  const domain = u.hostname.replace(/^www\./, "");
  if (NOT_A_SOURCE.test(u.href)) return null;

  for (const a of ATS) {
    if (a.host.test(u.hostname)) {
      return {
        sourceType: "employer_ats",
        domain,
        platform: a.name,
        companyHint: prettifySlug(a.slug(u)),
        isPosting: a.posting.test(u.pathname + u.search),
        authority: 3,
      };
    }
  }
  for (const p of PLATFORMS) {
    if (p.host.test(u.hostname)) {
      return {
        sourceType: "job_platform",
        domain,
        platform: p.name,
        companyHint: null,
        isPosting: p.posting.test(u.pathname),
        authority: 1,
      };
    }
  }
  const careerish = /^(careers?|jobs|join|work)\./i.test(u.hostname) || /\/(careers?|jobs?|join-us|opportunities|openings|internships?|students|university|early-careers?)(\/|$)/i.test(u.pathname);
  if (careerish) {
    return {
      sourceType: "official_career_site",
      domain,
      platform: null,
      companyHint: null,
      isPosting: /\/(jobs?|positions?|openings?|roles?|internships?|requisitions?|vacanc(y|ies))\/[^/]*[\w-]{6,}/i.test(u.pathname) || /[?&](job|gh_jid|jobid|req)=/i.test(u.search),
      authority: 3,
    };
  }
  return { sourceType: "other", domain, platform: null, companyHint: null, isPosting: false, authority: 0 };
}

export const SOURCE_TYPE_LABEL = {
  official_career_site: "Official career site",
  employer_ats: "Employer ATS",
  job_platform: "Job platform",
  other: "Other web page",
};

/** Hosts to aim TinySearch at during broad discovery, grouped by source category. */
export const DISCOVERY_SITES = {
  employer_ats: ["greenhouse.io", "jobs.lever.co", "jobs.ashbyhq.com", "myworkdayjobs.com", "jobs.smartrecruiters.com"],
  job_platform: ["internshala.com", "linkedin.com/jobs", "wellfound.com", "unstop.com"],
};
