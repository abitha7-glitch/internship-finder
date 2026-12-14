// @ts-check
/**
 * Skill vocabulary used to read postings and profiles.
 * `aliases` are spellings that mean the same skill. `related` lists skills
 * that make the student a partial fit (half credit) when the exact one is missing.
 * This is domain knowledge, not data about any company or listing.
 *
 * @typedef {{ name: string, aliases?: string[], related?: string[], family?: string }} Skill
 */

/** @type {Skill[]} */
export const SKILLS = [
  // Languages
  { name: "Python", aliases: ["python3", "py"], family: "lang" },
  { name: "Java", aliases: ["core java", "java se"], related: ["Kotlin", "C#"], family: "lang" },
  { name: "C++", aliases: ["cpp", "c plus plus"], related: ["C"], family: "lang" },
  { name: "C", aliases: ["c programming", "ansi c"], related: ["C++"], family: "lang" },
  { name: "C#", aliases: ["c sharp", "csharp"], related: [".NET", "Java"], family: "lang" },
  { name: "JavaScript", aliases: ["js", "ecmascript", "es6"], related: ["TypeScript"], family: "lang" },
  { name: "TypeScript", aliases: ["ts"], related: ["JavaScript"], family: "lang" },
  { name: "Go", aliases: ["golang"], family: "lang" },
  { name: "Rust", aliases: [], related: ["C++"], family: "lang" },
  { name: "Kotlin", aliases: [], related: ["Java", "Android"], family: "lang" },
  { name: "Swift", aliases: [], related: ["iOS"], family: "lang" },
  { name: "Dart", aliases: [], related: ["Flutter"], family: "lang" },
  { name: "R", aliases: ["r programming", "rstudio"], related: ["Statistics"], family: "lang" },
  { name: "MATLAB", aliases: [], family: "lang" },
  { name: "Scala", aliases: [], related: ["Java", "Spark"], family: "lang" },
  { name: "PHP", aliases: ["laravel"], family: "lang" },
  { name: "Ruby", aliases: ["ruby on rails", "rails"], family: "lang" },
  { name: "Bash", aliases: ["shell scripting", "shell script", "bash scripting"], related: ["Linux"], family: "lang" },
  { name: "Verilog", aliases: ["systemverilog", "vhdl"], related: ["Digital Design"], family: "hw" },

  // Web
  { name: "React", aliases: ["react.js", "reactjs"], related: ["JavaScript", "TypeScript", "Next.js"], family: "web" },
  { name: "Next.js", aliases: ["nextjs", "next js"], related: ["React"], family: "web" },
  { name: "Angular", aliases: ["angularjs"], related: ["TypeScript"], family: "web" },
  { name: "Vue", aliases: ["vue.js", "vuejs", "nuxt"], related: ["JavaScript"], family: "web" },
  { name: "HTML", aliases: ["html5"], related: ["CSS"], family: "web" },
  { name: "CSS", aliases: ["css3", "sass", "scss", "tailwind", "tailwindcss"], related: ["HTML"], family: "web" },
  { name: "Node.js", aliases: ["nodejs", "node js", "node"], related: ["JavaScript", "Express"], family: "web" },
  { name: "Express", aliases: ["express.js", "expressjs"], related: ["Node.js"], family: "web" },
  { name: "Django", aliases: [], related: ["Python", "Flask", "FastAPI"], family: "web" },
  { name: "Flask", aliases: [], related: ["Python", "Django", "FastAPI"], family: "web" },
  { name: "FastAPI", aliases: ["fast api"], related: ["Python", "Flask"], family: "web" },
  { name: "Spring Boot", aliases: ["spring framework", "springboot"], related: ["Java"], family: "web" },
  { name: ".NET", aliases: ["dotnet", "asp.net"], related: ["C#"], family: "web" },
  { name: "REST APIs", aliases: ["rest api", "restful"], related: ["GraphQL"], family: "web" },
  { name: "GraphQL", aliases: [], related: ["REST APIs"], family: "web" },

  // Mobile
  { name: "Android", aliases: ["android development"], related: ["Kotlin", "Java"], family: "mobile" },
  { name: "iOS", aliases: ["ios development"], related: ["Swift"], family: "mobile" },
  { name: "Flutter", aliases: [], related: ["Dart", "React Native"], family: "mobile" },
  { name: "React Native", aliases: [], related: ["React", "Flutter"], family: "mobile" },

  // Data and ML
  { name: "SQL", aliases: ["mysql", "postgresql", "postgres", "sqlite", "pl/sql", "t-sql"], related: ["Databases"], family: "data" },
  { name: "Databases", aliases: ["dbms", "database management"], related: ["SQL", "MongoDB"], family: "data" },
  { name: "MongoDB", aliases: ["mongo", "nosql"], related: ["Databases"], family: "data" },
  { name: "Redis", aliases: [], related: ["Databases"], family: "data" },
  { name: "Pandas", aliases: [], related: ["Python", "NumPy", "Data Analysis"], family: "data" },
  { name: "NumPy", aliases: ["numpy"], related: ["Python", "Pandas"], family: "data" },
  { name: "Data Analysis", aliases: ["data analytics"], related: ["Excel", "SQL", "Pandas"], family: "data" },
  { name: "Data Visualization", aliases: ["data visualisation", "tableau", "power bi", "powerbi", "matplotlib", "seaborn"], related: ["Data Analysis"], family: "data" },
  { name: "Excel", aliases: ["ms excel", "microsoft excel", "advanced excel", "spreadsheets"], related: ["Data Analysis"], family: "data" },
  { name: "Statistics", aliases: ["statistical analysis", "probability"], related: ["Data Analysis", "Machine Learning"], family: "data" },
  { name: "Machine Learning", aliases: ["ml", "scikit-learn", "sklearn"], related: ["Deep Learning", "Python", "Statistics"], family: "ml" },
  { name: "Deep Learning", aliases: ["neural networks", "dl"], related: ["Machine Learning", "PyTorch", "TensorFlow"], family: "ml" },
  { name: "PyTorch", aliases: ["torch"], related: ["TensorFlow", "Deep Learning"], family: "ml" },
  { name: "TensorFlow", aliases: ["keras", "tf"], related: ["PyTorch", "Deep Learning"], family: "ml" },
  { name: "NLP", aliases: ["natural language processing", "transformers", "hugging face", "huggingface"], related: ["Deep Learning", "LLMs"], family: "ml" },
  { name: "LLMs", aliases: ["large language models", "llm", "generative ai", "genai", "langchain", "rag", "prompt engineering"], related: ["NLP", "Machine Learning"], family: "ml" },
  { name: "Computer Vision", aliases: ["opencv", "image processing"], related: ["Deep Learning"], family: "ml" },
  { name: "Spark", aliases: ["apache spark", "pyspark", "hadoop", "big data"], related: ["SQL", "Scala"], family: "data" },

  // Systems, cloud, tooling
  { name: "Git", aliases: ["github", "gitlab", "version control"], family: "tool" },
  { name: "Linux", aliases: ["unix"], related: ["Bash"], family: "sys" },
  { name: "Docker", aliases: ["containers", "containerization"], related: ["Kubernetes"], family: "cloud" },
  { name: "Kubernetes", aliases: ["k8s"], related: ["Docker"], family: "cloud" },
  { name: "AWS", aliases: ["amazon web services", "ec2", "s3", "lambda"], related: ["Cloud Computing"], family: "cloud" },
  { name: "Azure", aliases: ["microsoft azure"], related: ["Cloud Computing"], family: "cloud" },
  { name: "GCP", aliases: ["google cloud", "google cloud platform", "firebase"], related: ["Cloud Computing"], family: "cloud" },
  { name: "Cloud Computing", aliases: ["cloud platforms"], related: ["AWS", "Azure", "GCP"], family: "cloud" },
  { name: "CI/CD", aliases: ["ci cd", "jenkins", "github actions", "devops"], related: ["Docker", "Git"], family: "cloud" },
  { name: "Data Structures", aliases: ["data structures and algorithms", "dsa", "algorithms"], related: ["C++", "Java"], family: "cs" },
  { name: "OOP", aliases: ["object oriented programming", "object-oriented"], related: ["Java", "C++"], family: "cs" },
  { name: "Operating Systems", aliases: ["os concepts"], related: ["Linux", "C"], family: "cs" },
  { name: "Computer Networks", aliases: ["networking", "tcp/ip"], related: ["Linux"], family: "cs" },
  { name: "System Design", aliases: ["distributed systems", "microservices"], related: ["REST APIs"], family: "cs" },
  { name: "Testing", aliases: ["unit testing", "selenium", "jest", "pytest", "qa", "test automation"], family: "tool" },
  { name: "Cybersecurity", aliases: ["information security", "penetration testing", "network security"], related: ["Computer Networks", "Linux"], family: "sec" },
  { name: "Embedded Systems", aliases: ["embedded", "microcontrollers", "arduino", "esp32", "rtos", "firmware"], related: ["C", "C++"], family: "hw" },
  { name: "Digital Design", aliases: ["vlsi", "fpga", "asic"], related: ["Verilog"], family: "hw" },
  { name: "Blockchain", aliases: ["web3", "solidity", "smart contracts"], family: "web3" },

  // Design and product
  { name: "Figma", aliases: [], related: ["UI/UX Design"], family: "design" },
  { name: "UI/UX Design", aliases: ["ui/ux", "ux design", "ui design", "user experience", "user research", "wireframing"], related: ["Figma"], family: "design" },
  { name: "Product Management", aliases: ["product manager", "product thinking", "roadmapping"], family: "product" },
  { name: "Communication", aliases: ["communication skills", "written communication"], family: "soft" },
];

/** @param {string} s */
export const normaliseToken = (s) => s.toLowerCase().replace(/\s+/g, " ").trim();

const byKey = new Map();
for (const skill of SKILLS) {
  byKey.set(normaliseToken(skill.name), skill);
  for (const a of skill.aliases ?? []) byKey.set(normaliseToken(a), skill);
}

/**
 * Maps any spelling ("reactjs", "Postgres") to its canonical skill name, or null.
 * @param {string} raw
 * @returns {string | null}
 */
export function canonicalSkill(raw) {
  const hit = byKey.get(normaliseToken(raw));
  return hit ? hit.name : null;
}

/** @param {string} name */
export function relatedSkills(name) {
  return SKILLS.find((s) => s.name === name)?.related ?? [];
}

/** @param {string} s */
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// One regex per spelling. Word boundaries are built by hand because \b fails on
// names such as "C++", "C#" and ".NET".
// Words that also appear in ordinary job-ad prose ("excel in a team", "a node in")
// are only recognised when the student types them, never from posting text.
const FREE_TEXT_SKIP = new Set(["excel", "communication", "communication skills", "node"]);

const MATCHERS = [];
for (const skill of SKILLS) {
  for (const spelling of [skill.name, ...(skill.aliases ?? [])]) {
    const s = normaliseToken(spelling);
    if (FREE_TEXT_SKIP.has(s)) continue;
    // Single letters and two-letter words cause false positives in free text.
    const risky = s.length <= 2 && !["c", "r", "go", "ml", "js", "ts", "qa", "os"].includes(s);
    if (risky) continue;
    let pattern;
    if (s === "c") pattern = /(?<![\w+#.])c(?![\w+#])(?=\s*(?:programming|language|,|\/|and|\)|$))/gi;
    else if (s === "r") pattern = /(?<![\w&-])r(?![\w&'’-])(?=\s*(?:programming|language|,|\/|and|\)|$))/gi;
    else if (s === "go") pattern = /(?<![\w-])go(?:lang)?(?![\w-])(?=\s*(?:programming|language|,|\/|and|\)|$))/gi;
    else pattern = new RegExp(`(?<![\\w])${escapeRe(s)}(?![\\w+#])`, "gi");
    MATCHERS.push({ skill: skill.name, pattern });
  }
}

/**
 * Extracts canonical skills mentioned in free text (a posting or a resume).
 * @param {string} text
 * @returns {string[]}
 */
export function extractSkills(text) {
  if (!text) return [];
  const found = new Set();
  for (const { skill, pattern } of MATCHERS) {
    pattern.lastIndex = 0;
    if (pattern.test(text)) found.add(skill);
  }
  return [...found];
}

/**
 * Parses a comma/newline list typed by the student into canonical skills.
 * Unknown entries are kept as typed so nothing the student wrote is dropped.
 * @param {string | string[]} input
 */
export function parseSkillList(input) {
  const parts = (Array.isArray(input) ? input : String(input ?? "").split(/[,;\n|]/))
    .map((p) => p.trim())
    .filter(Boolean);
  const out = new Set();
  for (const p of parts) out.add(canonicalSkill(p) ?? p);
  return [...out];
}
