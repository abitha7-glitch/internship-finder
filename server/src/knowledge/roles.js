// @ts-check
/**
 * Titles vary: "intern", "trainee", "apprentice", "graduate engineer trainee"
 * and "summer analyst" can all describe the same kind of role.
 */
export const INTERN_TITLE_RE =
  /\b(intern(ship)?s?|trainee|apprentice(ship)?|co-?op|summer (analyst|associate|engineer|student)|graduate engineer trainee|student (researcher|developer|engineer)|working student|industrial training|winter analyst)\b/i;

// Titles that mention interns without being internships.
export const NOT_INTERN_TITLE_RE =
  /\b(senior|sr\.?|staff|principal|lead|manager|director|head of|architect|recruiter|coordinator,? (university|campus)|intern(ship)? (program )?(manager|coordinator|recruiter)|mentor)\b/i;

/** @param {string} title */
export function looksLikeInternship(title) {
  if (!title) return false;
  return INTERN_TITLE_RE.test(title) && !NOT_INTERN_TITLE_RE.test(title);
}

/** Words removed when turning "Software Engineering Intern" into a search phrase. */
const ROLE_NOISE = /\b(intern(ship)?s?|trainee|apprentice|summer|winter|role|position|opening|job|student|the|an?|for)\b/gi;

/** @param {string} role */
export function roleCore(role) {
  const core = role.replace(ROLE_NOISE, " ").replace(/\s+/g, " ").trim();
  return core || role.trim();
}

/** Role families let "SDE intern" match a student who asked for "backend developer". */
export const ROLE_FAMILIES = {
  software: /\b(software|sde|swe|developer|engineering intern|programmer|backend|back-end|frontend|front-end|full[- ]?stack|web|application|platform|mobile|android|ios)\b/i,
  frontend: /\b(front[- ]?end|ui engineer|web developer|react)\b/i,
  backend: /\b(back[- ]?end|server|api|platform)\b/i,
  data: /\b(data (analyst|analytics|engineer|engineering|science|scientist)|business analyst|analytics|bi\b|business intelligence)\b/i,
  ml: /\b(machine learning|ml\b|ai\b|artificial intelligence|deep learning|computer vision|nlp|research (intern|scientist|engineer)|applied scientist|genai|llm)\b/i,
  devops: /\b(devops|sre|site reliability|cloud|infrastructure|platform engineer)\b/i,
  security: /\b(security|cyber|soc\b|penetration|appsec)\b/i,
  embedded: /\b(embedded|firmware|hardware|vlsi|fpga|asic|electronics|iot)\b/i,
  design: /\b(design|ux|ui\/ux|product designer|visual)\b/i,
  product: /\b(product (manager|management|analyst)|apm\b|program manager)\b/i,
  quant: /\b(quant|quantitative|trading|strategist)\b/i,
};

const RELATED_FAMILIES = {
  software: ["frontend", "backend", "devops"],
  frontend: ["software", "design"],
  backend: ["software", "devops"],
  data: ["ml", "quant"],
  ml: ["data", "software"],
  devops: ["software", "backend", "security"],
  security: ["devops"],
  embedded: ["software"],
  design: ["frontend", "product"],
  product: ["design", "data"],
  quant: ["data", "ml"],
};

/** @param {string} text */
export function roleFamilies(text) {
  return Object.entries(ROLE_FAMILIES)
    .filter(([, re]) => re.test(text))
    .map(([k]) => k);
}

/**
 * 1 when the title is in the same family as a preferred role, 0.5 when a
 * neighbouring family, otherwise word overlap scaled to at most 0.4.
 * @param {string} title
 * @param {string[]} preferredRoles
 */
export function roleFit(title, preferredRoles) {
  const t = roleFamilies(title);
  let best = 0;
  for (const role of preferredRoles) {
    const r = roleFamilies(role);
    if (r.some((f) => t.includes(f))) return 1;
    if (r.some((f) => (RELATED_FAMILIES[/** @type {keyof typeof RELATED_FAMILIES} */ (f)] ?? []).some((g) => t.includes(g)))) best = Math.max(best, 0.5);
    const words = (s) => new Set(roleCore(s).toLowerCase().split(/\W+/).filter((w) => w.length > 2));
    const a = words(title);
    const b = words(role);
    const shared = [...b].filter((w) => a.has(w)).length;
    if (b.size) best = Math.max(best, 0.4 * (shared / b.size));
  }
  return best;
}
