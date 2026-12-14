import { useId, useState, type FormEvent, type KeyboardEvent } from 'react'
import type { Health, ProfileForm, SearchMode, WorkMode } from '../types.ts'

const MODES: { id: SearchMode; name: string; detail: string }[] = [
  {
    id: 'hybrid',
    name: 'Hybrid',
    detail: 'Searches widely and puts your own companies first. The suggested default.',
  },
  {
    id: 'discover',
    name: 'Discover for me',
    detail: 'Searches employer job boards and internship sites for your roles. Finds companies you had not thought of.',
  },
  {
    id: 'target',
    name: 'My target companies',
    detail: 'Looks only at the companies you list. Fewer results, but every one is somewhere you want to work.',
  },
]

const WORK_MODES: { id: WorkMode; label: string }[] = [
  { id: 'any', label: 'Any' },
  { id: 'remote', label: 'Remote' },
  { id: 'hybrid', label: 'Hybrid' },
  { id: 'onsite', label: 'On-site' },
]

interface Props {
  value: ProfileForm
  onChange: (p: ProfileForm) => void
  onSubmit: () => void
  onRerank?: () => void
  canRerank: boolean
  busy: boolean
  health: Health | null
  error: string | null
}

function SkillInput({ skills, onChange }: { skills: string[]; onChange: (s: string[]) => void }) {
  const [draft, setDraft] = useState('')
  const id = useId()
  const add = (raw: string) => {
    const parts = raw.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean)
    if (!parts.length) return
    const next = [...skills]
    for (const p of parts) if (!next.some((s) => s.toLowerCase() === p.toLowerCase())) next.push(p)
    onChange(next)
    setDraft('')
  }
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault()
      add(draft)
    } else if (e.key === 'Backspace' && !draft && skills.length) {
      onChange(skills.slice(0, -1))
    }
  }
  return (
    <div className="field">
      <label htmlFor={id}>Skills</label>
      <div className="chips" onClick={() => document.getElementById(id)?.focus()}>
        {skills.map((s) => (
          <span className="chip" key={s}>
            {s}
            <button type="button" aria-label={`Remove ${s}`} onClick={() => onChange(skills.filter((x) => x !== s))}>
              ×
            </button>
          </span>
        ))}
        <input
          id={id}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKey}
          onBlur={() => add(draft)}
          placeholder={skills.length ? 'Add another' : 'Python, React, SQL…'}
          aria-describedby={`${id}-hint`}
        />
      </div>
      <p className="hint" id={`${id}-hint`}>Press Enter after each one. Spellings like “ReactJS” and “Postgres” are understood.</p>
    </div>
  )
}

export function SearchForm({ value, onChange, onSubmit, onRerank, canRerank, busy, health, error }: Props) {
  const set = <K extends keyof ProfileForm>(k: K, v: ProfileForm[K]) => onChange({ ...value, [k]: v })
  const setPref = <K extends keyof ProfileForm['preferences']>(k: K, v: ProfileForm['preferences'][K]) =>
    onChange({ ...value, preferences: { ...value.preferences, [k]: v } })
  const needsCompanies = value.mode !== 'discover'
  const submit = (e: FormEvent) => {
    e.preventDefault()
    onSubmit()
  }
  const years = Array.from({ length: 6 }, (_, i) => String(new Date().getFullYear() + i))

  return (
    <form className="search" onSubmit={submit} noValidate>
      <header className="search-intro">
        <h1>Which internships are worth applying to this week?</h1>
        <p>
          Tell it what you can do. It searches live careers pages and internship sites, opens every posting, scores it
          against your profile, and re-checks the best ones are still taking applications.
        </p>
      </header>

      <fieldset className="modes">
        <legend>How should it search?</legend>
        <div className="mode-grid">
          {MODES.map((m) => (
            <label key={m.id} className={`mode${value.mode === m.id ? ' is-on' : ''}`}>
              <input type="radio" name="mode" value={m.id} checked={value.mode === m.id} onChange={() => set('mode', m.id)} />
              <span className="mode-name">{m.name}</span>
              <span className="mode-detail">{m.detail}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="form-columns">
        <section className="sheet" aria-labelledby="about-you">
          <h2 id="about-you">About you</h2>
          <SkillInput skills={value.skills} onChange={(s) => set('skills', s)} />
          <div className="field">
            <label htmlFor="roles">Roles you want</label>
            <input id="roles" value={value.roles} onChange={(e) => set('roles', e.target.value)} placeholder="Software engineering intern, Data analyst intern" />
            <p className="hint">Separate roles with commas. The first one guides the search most.</p>
          </div>
          <div className="pair">
            <div className="field">
              <label htmlFor="degree">Degree</label>
              <input id="degree" value={value.degree} onChange={(e) => set('degree', e.target.value)} placeholder="B.Tech Computer Science" />
            </div>
            <div className="field">
              <label htmlFor="gradYear">Graduating in</label>
              <select id="gradYear" value={value.gradYear} onChange={(e) => set('gradYear', e.target.value)}>
                <option value="">Choose a year</option>
                {years.map((y) => (
                  <option key={y}>{y}</option>
                ))}
              </select>
            </div>
          </div>
          <details className="resume" open={Boolean(value.resumeText)}>
            <summary>Paste resume text (optional)</summary>
            <textarea
              value={value.resumeText}
              onChange={(e) => set('resumeText', e.target.value)}
              rows={6}
              placeholder="Only skills are read from this, and it is not saved after you close the page."
            />
          </details>
        </section>

        <section className="sheet" aria-labelledby="what-you-want">
          <h2 id="what-you-want">What you want</h2>
          <div className={`field${needsCompanies ? '' : ' is-muted'}`}>
            <label htmlFor="companies">Companies to look at</label>
            <textarea
              id="companies"
              rows={4}
              value={value.companies}
              onChange={(e) => set('companies', e.target.value)}
              placeholder={'One per line, as a name or a careers page link:\nCompany name\nhttps://careers.example.com/jobs'}
              disabled={!needsCompanies}
            />
            <p className="hint">
              {needsCompanies ? 'A careers link is faster and cheaper than a name, because nothing has to be searched first.' : 'Not used when it discovers for you.'}
            </p>
          </div>
          <div className="pair">
            <div className="field">
              <label htmlFor="location">Location</label>
              <input id="location" value={value.preferences.location} onChange={(e) => setPref('location', e.target.value)} placeholder="Bengaluru, or India" />
            </div>
            <div className="field">
              <span className="label" id="wm-label">Work mode</span>
              <div className="segmented" role="radiogroup" aria-labelledby="wm-label">
                {WORK_MODES.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    role="radio"
                    aria-checked={value.preferences.workMode === w.id}
                    className={value.preferences.workMode === w.id ? 'is-on' : ''}
                    onClick={() => setPref('workMode', w.id)}
                  >
                    {w.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="pair">
            <div className="field">
              <label htmlFor="minDuration">Shortest length, months</label>
              <input id="minDuration" inputMode="numeric" value={value.preferences.minDurationMonths} onChange={(e) => setPref('minDurationMonths', e.target.value.replace(/[^\d.]/g, ''))} placeholder="2" />
            </div>
            <div className="field">
              <label htmlFor="minStipend">Lowest stipend, ₹ a month</label>
              <input id="minStipend" inputMode="numeric" value={value.preferences.minStipendMonthly} onChange={(e) => setPref('minStipendMonthly', e.target.value.replace(/[^\d]/g, ''))} placeholder="10000" />
            </div>
          </div>
          <div className="field">
            <label htmlFor="domains">Fields you like</label>
            <input id="domains" value={value.preferences.domains} onChange={(e) => setPref('domains', e.target.value)} placeholder="fintech, healthcare, developer tools" />
          </div>
          <p className="note">These change the order of results. They never hide a role; you can filter the list yourself afterwards.</p>
        </section>
      </div>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <div className="actions">
        <button type="submit" className="primary" disabled={busy || health?.tinyfishConfigured === false}>
          {busy ? 'Searching…' : 'Search live sources'}
        </button>
        {canRerank && onRerank && (
          <button type="button" className="secondary" onClick={onRerank} disabled={busy}>
            Re-score the last results
          </button>
        )}
        {health && (
          <p className="budget">
            Uses at most {health.budgets.searchQueries} searches, {health.budgets.detailPages} page reads and {health.budgets.agentRuns} browser agent runs.
            {canRerank ? ' Re-scoring makes no new web requests.' : ''}
          </p>
        )}
      </div>
    </form>
  )
}
