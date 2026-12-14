# Internship Finder

Find internships that are open right now and fit your skills. Internship Finder searches live employer job boards, careers pages and internship sites with [TinyFish](https://tinyfish.ai), opens every posting, scores it against your profile, and re-checks that the best matches are still open.

Built for **Bounty 1: Internship Finder** at the TinyFish × GDG on Campus VIT Vellore Build Day.

## What it does

- **Three search modes.** *Discover for me* searches widely. *My target companies* looks only at companies you list (by name or careers URL). *Hybrid* does both and puts your companies first. Hybrid is the default.
- **Live sources, nothing hardcoded.** TinySearch finds postings at run time on employer job boards (Greenhouse, Lever, Ashby, Workday, SmartRecruiters), on internship platforms, and on careers pages. The code has no list of companies and no stored results.
- **Reads each posting.** TinyFetch opens each posting and reads its text. The app pulls out location, work mode, duration, stipend, eligibility (in the page's own words), required skills, posting date and deadline. TinyAgent works careers sites that need a search box, filters or pagination, and pages that only render with scripts.
- **Prefers the authoritative source.** Each result is tagged as an official careers page, an employer job board (ATS) or a job platform. When a job-platform posting links to the employer's listing, the app follows the link and uses that listing as the preferred source.
- **Explains every score.** Each role gets a 0 to 100 score made of named parts: skills 45, kind of role 20, eligibility 15, preferences 15, still open 5, plus 5 for your target companies. Each result shows the skills you have (highlighted), the ones you have something close to, the ones you lack (underlined), and a one-paragraph reason.
- **Never invents data.** Anything a page does not state is shown as *not stated*. Logins, CAPTCHAs and bot blocks are reported as failed sources, never bypassed.
- **Verifies the shortlist.** The top matches are opened again at run time, skipping the cache, and labelled *open*, *closed* or *not confirmed*, with a confidence value.
- **Merges duplicates.** One role posted on several sites, or for several cities, becomes a single result that keeps every link.
- **Exports.** You can download results as CSV or JSON, or download deadlines as an `.ics` calendar file.
- **Extras.**
  - Resume gap analysis: the skills missing most often among your best matches.
  - An application tracker stored in your browser.
  - Re-scoring the last results against an edited profile, with no new web calls.

## Quick start

You need Node.js 20.19 or newer and a TinyFish API key from <https://agent.tinyfish.ai/api-keys>.

```bash
git clone https://github.com/<your-username>/internship-finder.git
cd internship-finder
npm install                 # also installs the frontend
cp .env.example .env        # Windows PowerShell: Copy-Item .env.example .env
# open .env and set TINYFISH_API_KEY
npm run dev
```

Open <http://localhost:5173>. The API runs on port 8787, and Vite forwards `/api` to it.

To run it as one server, use `npm run build` and then `npm start`, then open <http://localhost:8787>.

## Trying it as a judge

1. Leave the mode on **Hybrid**. Add skills `React, JavaScript, SQL`, the role `Frontend developer intern`, graduation year, and location `Bengaluru`. Add one or two companies under *Companies to look at*. Run the search.
2. Watch the seven steps finish one by one. Agent progress, with a link to watch the browser, appears when a careers site needs one.
3. Open **Why this score** on a result. It shows the score breakdown, the eligibility text quoted from the page, and every source link with the time it was read.
4. Go back to **Search**, change the profile to `Python, PyTorch, Machine Learning` with the role `Machine learning intern`, and run again. The rankings change, and each one is explained. To compare instantly, use **Re-score the last results**, which uses the same postings without new web calls.
5. Try **Discover for me** and **My target companies** on their own. If nothing suitable is found, the page explains why.
6. Open a few **Open on …** links to check the details against the source pages. Open **sources could not be read** in the sidebar to see what failed and why.

## How it works

Each stage is a separate module under `server/src/pipeline/`:

| Stage | File | What happens |
| --- | --- | --- |
| 1. Input and profile | `profile.js` | Validates and normalises the form into one typed request. Takes only skills from resume text. |
| 2. Discovery | `discovery.js` | Builds TinySearch queries from the profile and classifies each hit by source type and domain. Search snippets are only leads, never evidence. |
| 3. Extraction | `extraction.js`, `fields.js` | Turns careers boards into posting links (Fetch for ATS boards, Agent for custom or scripted sites), then reads each posting with TinyFetch. |
| 4. Normalisation | `normalize.js`, `records.js` | ISO dates (day-first for Indian formats), one spelling per city, a monthly ₹ figure for comparison, and de-duplication across sources. |
| 5. Ranking | `ranking.js` | Scores 0 to 100 from named parts, gives partial credit for related skills, checks batch year and degree, and writes the rationale. |
| 6. Verification | `verification.js` | Re-opens the shortlist without the cache and labels each role open, closed or unverified with a confidence. |
| 7. Presentation and export | `export.js`, `frontend/` | Streams progress over server-sent events. Shows filters, coverage by source category and failed sources. Exports CSV, JSON and ICS. |

### Using TinyFish economically

- **TinySearch** handles discovery: at most 12 queries per search, plus one per target company.
- **TinyFetch** reads postings in batches of up to 10 URLs per request.
- **TinyAgent** is used only when a page needs clicking, filtering or paging, or when Fetch gets almost no text back. It is capped at 3 runs per search by default and streams its progress to the UI.
- A session cache means the same page is never fetched twice for the same query. The verification pass skips the cache on purpose.
- Every call has a timeout, concurrency is limited per call type, and only transient failures (rate limits, 5xx, dropped connections) are retried, once. One failed source never stops the search.
- The results sidebar shows how many Search, Fetch and Agent calls a run made.

All budgets can be set in `.env` (see `.env.example`).

## Project structure

```
internship-finder/
├── server/                 Node.js API, no runtime dependencies
│   ├── src/
│   │   ├── index.js        HTTP server: /api/search (SSE), rerank, export, static files
│   │   ├── config.js       .env loading and budgets
│   │   ├── tinyfish/       Search, Fetch and Agent (SSE) client
│   │   ├── knowledge/      skill vocabulary, role families, source types (no company data)
│   │   ├── lib/            concurrency limiter, timeouts, retry, cache
│   │   └── pipeline/       the seven stages
│   └── test/               node:test suites with a fake TinyFish API
├── frontend/               React + TypeScript + Vite
│   └── src/components/     search form, live progress, results, tracker, how it works
├── scripts/dev.mjs         runs API and web together
└── .github/workflows/ci.yml
```

## Tests

```bash
npm test
```

The tests run offline against a fake TinyFish API that serves made-up pages for fictional employers. They cover:

- field extraction, and values that are missing staying missing
- date, place and pay normalisation
- de-duplication
- related-skill credit and eligibility checks
- two profiles giving different rankings
- CSV escaping and formula-injection guarding
- ICS output
- agent SSE parsing
- one source timing out without stopping the run

## Limits

- Fields are read from page text with rules, not a language model. Unusual layouts can hide a deadline or stipend; those then show as *not stated* rather than a guess.
- The skill vocabulary covers common CS, data, design and hardware skills. Skills outside it are kept from your profile but are not recognised in postings.
- Sites that block automated reading, need a login, or show a CAPTCHA appear under failed sources.
- Finished runs are kept in server memory only, so exports and re-scoring stop working after a restart.
- Not built: TinyMonitor alerts for new postings.

## Responsible use

- Read-only. It never logs in, applies or submits a form.
- It stores no personal data on the server beyond the current session. Resume text is used only to pick out skills and is not saved. The tracker lives in your browser.
- Keys are read from environment variables. `.env` is git-ignored.
- Information is time-stamped and may change. Confirm on the employer's page before you apply.

## License

[MIT](LICENSE)
