const STEPS = [
  ['Read your profile', 'Your skills, roles, degree and preferences are checked and tidied. Only skills are taken from pasted resume text, and the text is not kept.'],
  ['Find sources', 'TinySearch looks for postings on employer job boards (Greenhouse, Lever, Ashby, Workday, SmartRecruiters), on internship sites, and for the careers pages of companies you list. Nothing is picked from a fixed list of companies.'],
  ['Open each posting', 'TinyFetch reads each posting page. When a careers site needs its search box, filters or pages clicked, or only renders with scripts, the TinyAgent browser does it instead, within a budget of agent runs per search.'],
  ['Clean up', 'Dates become calendar dates, city spellings are unified, pay becomes a monthly figure for comparison, and the same role posted in several places becomes one result that keeps every link.'],
  ['Score', 'Each role gets 0 to 100: skills 45, kind of role 20, eligibility 15, your preferences 15, still open 5, plus 5 if it is on your company list. Related skills, like JavaScript for a TypeScript role, earn half credit.'],
  ['Re-check', 'The best matches are opened again, skipping the cache, and marked open, closed, or not confirmed when the page could not be read.'],
  ['Show and export', 'Results come with the link they were read from, when it was read, and why they scored as they did. Download them as CSV, JSON or a calendar of deadlines.'],
]

export function HowItWorks() {
  return (
    <section className="how">
      <h1>How a search works</h1>
      <p className="lede">Each search runs these steps in order, live, every time. Progress is shown as it happens.</p>
      <ol className="how-steps">
        {STEPS.map(([title, body]) => (
          <li key={title}>
            <h2>{title}</h2>
            <p>{body}</p>
          </li>
        ))}
      </ol>
      <h2>What it will not do</h2>
      <ul className="plain-list">
        <li>Invent a deadline, stipend, eligibility rule or link. Anything a page does not state is shown as not stated.</li>
        <li>Log in, solve a CAPTCHA, or get around bot protection. Those sources are listed as failed, with the reason.</li>
        <li>Apply on your behalf or fill in any form.</li>
        <li>Store your data on a server. Finished searches live in the server’s memory until it restarts; your tracker lives in your browser.</li>
      </ul>
      <p className="muted">Fields are read from page text, which can be wrong or change after it is read. Always confirm on the employer’s page before applying.</p>
    </section>
  )
}
