import { test } from "node:test";
import assert from "node:assert/strict";
import { extractSkills, parseSkillList, canonicalSkill } from "../src/knowledge/skills.js";
import { classifySource } from "../src/knowledge/sources.js";
import { looksLikeInternship, roleFit } from "../src/knowledge/roles.js";
import { extractFields, parseTitle } from "../src/pipeline/fields.js";
import { GREENHOUSE_POSTING, PLATFORM_POSTING, CLOSED_POSTING } from "./fixtures/pages.js";

test("skill aliases map to one canonical name", () => {
  assert.equal(canonicalSkill("reactjs"), "React");
  assert.equal(canonicalSkill("Postgres"), "SQL");
  assert.deepEqual(parseSkillList("python, ReactJS, C++, Rust, quantum knitting"), ["Python", "React", "C++", "Rust", "quantum knitting"]);
});

test("skills are found in free text without false hits on ordinary words", () => {
  const found = extractSkills("We use C++ and Python. You will excel in a fast-paced team and rest easy. Spring 2027 cohort.");
  assert.ok(found.includes("C++"));
  assert.ok(found.includes("Python"));
  assert.ok(!found.includes("Excel"));
  assert.ok(!found.includes("REST APIs"));
  assert.ok(!found.includes("Spring Boot"));
});

test("internship titles are recognised across wording, and look-alikes are rejected", () => {
  for (const t of ["Software Engineering Intern", "Graduate Engineer Trainee", "Summer Analyst 2027", "Data Science Internship", "Co-op, Firmware"]) {
    assert.ok(looksLikeInternship(t), t);
  }
  for (const t of ["Senior Software Engineer", "Internship Program Manager", "Internal Tools Engineer", "University Recruiter, Interns"]) {
    assert.ok(!looksLikeInternship(t), t);
  }
});

test("role families match related titles", () => {
  assert.equal(roleFit("SDE Intern", ["Backend developer intern"]), 1);
  assert.equal(roleFit("Machine Learning Intern", ["Data analyst"]), 0.5);
  assert.ok(roleFit("Marketing Intern", ["Software engineering intern"]) < 0.5);
});

test("sources are classified by kind and authority", () => {
  const gh = classifySource("https://job-boards.greenhouse.io/examplelabs/jobs/4012345");
  assert.equal(gh?.sourceType, "employer_ats");
  assert.equal(gh?.isPosting, true);
  assert.equal(gh?.companyHint, "Examplelabs");
  const board = classifySource("https://jobs.lever.co/example-labs");
  assert.equal(board?.isPosting, false);
  assert.equal(classifySource("https://internshala.com/internship/detail/data-science-internship-123")?.sourceType, "job_platform");
  assert.equal(classifySource("https://careers.example.com/jobs/software-intern-2027")?.sourceType, "official_career_site");
  assert.equal(classifySource("https://medium.com/@x/how-i-got-an-internship"), null);
});

test("page titles give title and company", () => {
  assert.deepEqual(parseTitle("Job Application for Software Engineering Intern at Example Labs", "Greenhouse"), { title: "Software Engineering Intern", company: "Example Labs" });
  assert.deepEqual(parseTitle("Example Labs hiring Data Intern in Pune, Maharashtra, India | LinkedIn", "LinkedIn"), { title: "Data Intern", company: "Example Labs" });
});

test("fields are extracted as stated from an ATS posting", () => {
  const f = extractFields({ text: GREENHOUSE_POSTING, pageTitle: "Job Application for Software Engineering Intern, Summer 2027 at Example Labs", searchTitle: "", platform: "Greenhouse", companyHint: null });
  assert.equal(f.company, "Example Labs");
  assert.match(f.locationText ?? "", /Bangalore/);
  assert.equal(f.workModeText, "Hybrid");
  assert.equal(f.durationText, "6 months");
  assert.match(f.stipendText ?? "", /40,000/);
  assert.equal(f.deadlineText, "15 January 2027");
  for (const s of ["JavaScript", "React", "SQL", "Docker"]) assert.ok(f.skills.includes(s), s);
  assert.ok(f.eligibility.some((e) => e.includes("graduating in 2027 or 2028")));
  assert.ok(!f.eligibility.some((e) => /equal opportunity/i.test(e)));
  assert.equal(f.closedSignal, null);
});

test("fields from a job-platform posting, including relative dates", () => {
  const f = extractFields({ text: PLATFORM_POSTING, pageTitle: "Data Science Internship at Example Analytics in Chennai", searchTitle: "", platform: "Internshala", companyHint: null });
  assert.equal(f.company, "Example Analytics");
  assert.equal(f.title, "Data Science Internship");
  assert.equal(f.durationText, "3 Months");
  assert.match(f.stipendText ?? "", /15,000/);
  assert.equal(f.deadlineText, "3 Feb' 27");
  assert.equal(f.postedText, "2 days ago");
  assert.ok(f.eligibility.some((e) => e.includes("2026 batch")));
});

test("missing values stay null instead of being guessed", () => {
  const f = extractFields({ text: "# Design Intern\nHelp us design things.", pageTitle: "Design Intern", searchTitle: "", platform: null, companyHint: null });
  assert.equal(f.deadlineText, null);
  assert.equal(f.stipendText, null);
  assert.equal(f.durationText, null);
  assert.deepEqual(f.eligibility, []);
});

test("closed postings are detected", () => {
  const f = extractFields({ text: CLOSED_POSTING, pageTitle: "Frontend Intern", searchTitle: "", platform: null, companyHint: null });
  assert.ok(f.closedSignal);
});
