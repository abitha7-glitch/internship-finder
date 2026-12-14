import { useState } from 'react'
import type { Posting } from '../types.ts'
import { deadlineText, daysUntil, formatDate, formatTime, SOURCE_LABEL, STATUS_LABEL, WORK_MODE_LABEL } from '../format.ts'

interface Props {
  posting: Posting
  rank: number
  tracked: boolean
  onTrack: (p: Posting) => void
}

const BREAKDOWN_LABEL: Record<string, string> = {
  skills: 'Skills',
  role: 'Kind of role',
  eligibility: 'Eligibility',
  preferences: 'Your preferences',
  status: 'Still open',
  preferred_employer: 'Your company list',
}
const BREAKDOWN_MAX: Record<string, number> = { skills: 45, role: 20, eligibility: 15, preferences: 15, status: 5, preferred_employer: 5 }

export function ResultRow({ posting: p, rank, tracked, onTrack }: Props) {
  const [open, setOpen] = useState(false)
  const days = daysUntil(p.deadline)
  const urgent = days !== null && days >= 0 && days <= 7
  const detailsId = `details-${p.id}`
  const other = p.all_source_urls.filter((u) => u !== p.preferred_source)

  return (
    <article className={`result is-${p.status}`} aria-labelledby={`title-${p.id}`}>
      <div className="score" aria-label={`Match ${p.match_score} out of 100`}>
        <span className="score-mark" style={{ width: `${Math.max(18, p.match_score)}%` }} aria-hidden="true" />
        <span className="score-num">{p.match_score}</span>
      </div>

      <div className="result-body">
        <h3 id={`title-${p.id}`}>
          <span className="visually-hidden">Rank {rank}: </span>
          {p.role_title}
        </h3>
        <p className="result-company">
          {p.company}
          {p.found_by === 'target' && <span className="tag">On your list</span>}
        </p>
        <p className="result-meta">
          <span>{p.locations.length ? p.locations.join(', ') : 'Location not stated'}</span>
          {!(p.work_mode === 'remote' && p.locations.join() === 'Remote') && <span>{WORK_MODE_LABEL[p.work_mode]}</span>}
          {p.stipend !== 'not stated' && <span>{p.stipend}</span>}
          {p.duration !== 'not stated' && <span>{p.duration}</span>}
        </p>

        {p.skills_required.length > 0 && (
          <p className="skills" aria-label="Skills the posting asks for">
            {p.matched_skills.map((s) => (
              <mark key={s} className="skill has" title="You have this">
                {s}
              </mark>
            ))}
            {p.related_skills.map((s) => (
              <span key={s} className="skill near" title="You have something close to this">
                {s}
              </span>
            ))}
            {p.missing_skills.map((s) => (
              <span key={s} className="skill lack" title="You do not list this">
                {s}
              </span>
            ))}
          </p>
        )}

        <p className="result-facts">
          <span className={`status is-${p.status}`}>
            {STATUS_LABEL[p.status]}
            {p.verified_at && p.status !== 'unverified' ? `, checked ${formatTime(p.verified_at)}` : ''}
          </span>
          <span className={urgent ? 'deadline is-urgent' : 'deadline'}>{deadlineText(p.deadline)}</span>
          <span className="source">
            {SOURCE_LABEL[p.source_type]}, {p.source_domain}
          </span>
        </p>

        <div className="result-actions">
          <a className="apply" href={p.apply_url} target="_blank" rel="noreferrer">
            Open on {p.source_domain}
          </a>
          <button type="button" className="secondary small" onClick={() => onTrack(p)} disabled={tracked} aria-pressed={tracked}>
            {tracked ? 'In tracker' : 'Track'}
          </button>
          <button type="button" className="text-button" aria-expanded={open} aria-controls={detailsId} onClick={() => setOpen(!open)}>
            {open ? 'Hide details' : 'Why this score'}
          </button>
        </div>

        {open && (
          <div className="details" id={detailsId}>
            <p className="rationale">{p.match_rationale}</p>
            {p.flags.length > 0 && (
              <ul className="flags">
                {p.flags.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            )}
            <table className="breakdown">
              <caption>How the {p.match_score} adds up</caption>
              <tbody>
                {Object.entries(p.score_breakdown).map(([k, v]) => (
                  <tr key={k}>
                    <th scope="row">{BREAKDOWN_LABEL[k] ?? k}</th>
                    <td>
                      <span className="bar" aria-hidden="true">
                        <span style={{ width: `${(v / (BREAKDOWN_MAX[k] ?? 10)) * 100}%` }} />
                      </span>
                    </td>
                    <td className="num">
                      {v} of {BREAKDOWN_MAX[k] ?? '?'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="detail-grid">
              <div>
                <h4>Eligibility, as written</h4>
                {p.eligibility[0] === 'not stated' ? (
                  <p className="muted">The posting does not state any.</p>
                ) : (
                  p.eligibility.map((e) => <blockquote key={e}>{e}</blockquote>)
                )}
              </div>
              <div>
                <h4>Dates</h4>
                <dl>
                  <dt>Deadline</dt>
                  <dd>
                    {p.deadline === 'not stated' ? 'Not stated' : p.deadline === 'rolling' ? 'Rolling' : formatDate(p.deadline)}
                    {p.deadline_as_written && p.deadline !== 'rolling' ? <span className="muted"> (page says “{p.deadline_as_written}”)</span> : null}
                  </dd>
                  <dt>Posted</dt>
                  <dd>{p.posted_date === 'not stated' ? 'Not stated' : formatDate(p.posted_date)}</dd>
                  <dt>Status</dt>
                  <dd>
                    {p.status_reason} <span className="muted">(confidence {Math.round(p.confidence * 100)}%)</span>
                  </dd>
                </dl>
              </div>
            </div>

            {p.responsibilities.length > 0 && (
              <>
                <h4>What you would do</h4>
                <ul className="plain-list">
                  {p.responsibilities.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              </>
            )}

            <h4>Where this came from</h4>
            <ul className="plain-list provenance">
              <li>
                <a href={p.preferred_source} target="_blank" rel="noreferrer">
                  {p.preferred_source}
                </a>{' '}
                <span className="muted">
                  most authoritative link, read {formatTime(p.retrieved_at)}
                  {p.via_agent ? ' by the browser agent' : ''}
                </span>
              </li>
              {other.map((u) => (
                <li key={u}>
                  <a href={u} target="_blank" rel="noreferrer">
                    {u}
                  </a>{' '}
                  <span className="muted">same role, also listed here</span>
                </li>
              ))}
            </ul>
            <p className="muted small-print">Details are read from the page and can change. Confirm on the official page before you apply.</p>
          </div>
        )}
      </div>
    </article>
  )
}
