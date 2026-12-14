import { test } from "node:test";
import assert from "node:assert/strict";
import { toIsoDate, normaliseLocations, stipendMonthlyInr, durationMonths, dedupe, titleKey } from "../src/pipeline/normalize.js";
import { buildRequest } from "../src/pipeline/profile.js";
import { rank, compareSkills, eligibilityFit } from "../src/pipeline/ranking.js";
import { toCsv, toIcs } from "../src/pipeline/export.js";

const NOW = new Date("2026-12-14T06:00:00Z");

test("dates in common formats become ISO", () => {
  assert.equal(toIsoDate("15 January 2027"), "2027-01-15");
  assert.equal(toIsoDate("January 15th, 2027"), "2027-01-15");
  assert.equal(toIsoDate("15/01/2027"), "2027-01-15");
  assert.equal(toIsoDate("3 Feb' 27"), "2027-02-03");
  assert.equal(toIsoDate("2027-03-01"), "2027-03-01");
  assert.equal(toIsoDate("2 days ago", NOW), "2026-12-12");
  assert.equal(toIsoDate("31/02/2027"), null);
  assert.equal(toIsoDate("soon"), null);
});

test("places get one spelling", () => {
  assert.deepEqual(normaliseLocations("Bangalore, Karnataka, India; Remote"), ["Bengaluru, India", "Remote"]);
  assert.deepEqual(normaliseLocations("Gurgaon / Mumbai"), ["Gurugram, India", "Mumbai, India"]);
  assert.deepEqual(normaliseLocations(null), []);
});

test("money and duration become comparable numbers", () => {
  assert.equal(stipendMonthlyInr("₹ 15,000 /month"), 15000);
  assert.equal(stipendMonthlyInr("₹40k per month"), 40000);
  assert.equal(stipendMonthlyInr("6 LPA"), 50000);
  assert.equal(stipendMonthlyInr("$30/hour"), null);
  assert.equal(stipendMonthlyInr("Unpaid"), 0);
  assert.equal(durationMonths("6 months"), 6);
  assert.equal(durationMonths("8-12 weeks"), 1.8);
});

test("cross-posted roles merge and keep every link", () => {
  assert.equal(titleKey("Software Engineer Intern (Bengaluru) - Summer 2027"), titleKey("Software Engineer Intern"));
  const base = { company: "Example Labs", role_title: "Software Engineer Intern", skills_required: ["React"], deadline: "not stated" };
  const merged = dedupe([
    { ...base, authority: 1, source_url: "https://internshala.com/x", all_source_urls: [], locations: ["Mumbai, India"], deadline: "2027-01-15" },
    { ...base, authority: 3, source_url: "https://job-boards.greenhouse.io/examplelabs/jobs/1", all_source_urls: [], locations: ["Bengaluru, India"], skills_required: ["SQL"] },
  ]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].source_url, "https://job-boards.greenhouse.io/examplelabs/jobs/1");
  assert.equal(merged[0].all_source_urls.length, 2);
  assert.deepEqual(merged[0].locations.sort(), ["Bengaluru, India", "Mumbai, India"]);
  assert.equal(merged[0].deadline, "2027-01-15");
});

test("skill comparison gives partial credit for related skills", () => {
  const r = compareSkills(["React", "TypeScript", "Docker"], ["React", "JavaScript"]);
  assert.deepEqual(r.matched, ["React"]);
  assert.deepEqual(r.related, ["TypeScript"]);
  assert.deepEqual(r.missing, ["Docker"]);
});

test("eligibility reads batch years and never guesses", () => {
  const req = /** @type {any} */ ({ gradYear: 2028, degree: "B.Tech CSE" });
  assert.equal(eligibilityFit(["Graduating in 2027 or 2028."], req).mismatch, false);
  assert.equal(eligibilityFit(["Open to the 2026 batch only."], req).mismatch, true);
  assert.equal(eligibilityFit(["not stated"], req).note, "No eligibility rules stated");
});

/** @param {Partial<any>} o */
function posting(o) {
  return {
    id: o.role_title, search_mode: "discover", company: "Example", role_title: "Intern", is_internship: true,
    source_type: "employer_ats", source_url: `https://x/${o.role_title}`, authority: 3, location: "not stated",
    locations: [], work_mode: "not stated", duration: "not stated", duration_months: null, stipend: "not stated",
    stipend_monthly_inr: null, eligibility: ["not stated"], skills_required: [], responsibilities: [], deadline: "not stated",
    status: "unverified", found_by: "discover", all_source_urls: [], ...o,
  };
}

test("different profiles produce different, explained rankings", () => {
  const pool = () => [
    posting({ role_title: "Frontend Engineering Intern", skills_required: ["React", "TypeScript", "CSS"], locations: ["Bengaluru, India"] }),
    posting({ role_title: "Machine Learning Intern", skills_required: ["Python", "PyTorch", "Machine Learning"], locations: ["Remote"], work_mode: "remote" }),
    posting({ role_title: "Data Analyst Intern", skills_required: ["SQL", "Excel", "Data Visualization"], locations: ["Chennai, India"] }),
  ];
  const web = buildRequest({ mode: "discover", skills: "React, TypeScript, CSS, Node.js", roles: "Frontend developer intern", gradYear: 2028, preferences: { location: "Bengaluru" } });
  const ml = buildRequest({ mode: "discover", skills: "Python, PyTorch, NumPy", roles: "Machine learning intern", gradYear: 2028, preferences: { workMode: "remote" } });
  assert.ok(web.ok && ml.ok);
  const a = rank(pool(), web.request);
  const b = rank(pool(), ml.request);
  assert.equal(a[0].role_title, "Frontend Engineering Intern");
  assert.equal(b[0].role_title, "Machine Learning Intern");
  assert.notDeepEqual(a.map((p) => p.role_title), b.map((p) => p.role_title));
  assert.match(a[0].match_rationale, /You have 3 of 3 listed skills/);
  assert.ok(b[0].missing_skills.length === 0 || b[0].missing_skills.includes("Machine Learning") === false);
});

test("closed roles rank last and are never shown as open", () => {
  const req = buildRequest({ skills: "React", roles: "Frontend intern" });
  assert.ok(req.ok);
  const ranked = rank([posting({ role_title: "Frontend Intern A", skills_required: ["React"], status: "closed" }), posting({ role_title: "Backend Intern", skills_required: ["Go"] })], req.request);
  assert.equal(ranked.at(-1).status, "closed");
});

test("profile validation explains what is missing", () => {
  const r = buildRequest({ mode: "target", skills: "", roles: "" });
  assert.equal(r.ok, false);
  assert.equal(r.errors.length, 3);
  const resume = buildRequest({ roles: "SDE intern", resumeText: "Built a Flask app with PostgreSQL and Docker." });
  assert.ok(resume.ok);
  assert.deepEqual(resume.request.resumeSkills.sort(), ["Docker", "Flask", "SQL"]);
});

test("CSV escapes text and blocks formula injection; ICS has one event per dated deadline", () => {
  const rows = [posting({ role_title: '=HYPERLINK("x")', company: 'A, "B"', deadline: "2027-01-15", match_score: 80, status: "open" }), posting({ role_title: "No date", deadline: "rolling" })];
  const csv = toCsv(rows);
  assert.match(csv, /"'=HYPERLINK\(""x""\)"/);
  assert.match(csv, /"A, ""B"""/);
  const ics = toIcs(rows, NOW);
  assert.equal(ics.match(/BEGIN:VEVENT/g)?.length, 1);
  assert.match(ics, /DTSTART;VALUE=DATE:20270115/);
});
