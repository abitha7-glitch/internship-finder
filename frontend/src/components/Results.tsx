import { useMemo, useState } from 'react'
import type { Posting, RunResult, SourceType, Status } from '../types.ts'
import { exportUrl } from '../api.ts'
import { daysUntil, formatTime, SOURCE_LABEL } from '../format.ts'
import { ResultRow } from './ResultRow.tsx'

interface Props {
  run: RunResult | null
  partial: Posting[]
  running: boolean
  trackedIds: Set<string>
  onTrack: (p: Posting) => void
  onEdit: () => void
}

type Sort = 'score' | 'deadline'

export function Results({ run, partial, running, trackedIds, onTrack, onEdit }: Props) {
  const [status, setStatus] = useState<'all' | Status>('all')
  const [source, setSource] = useState<'all' | SourceType>('all')
  const [mode, setMode] = useState<'all' | 'remote' | 'hybrid' | 'onsite'>('all')
  const [minScore, setMinScore] = useState(0)
  const [hideClosed, setHideClosed] = useState(true)
  const [text, setText] = useState('')
  const [sort, setSort] = useState<Sort>('score')

  const all = run?.results ?? partial
  const shown = useMemo(() => {
    const q = text.trim().toLowerCase()
    const list = all.filter(
      (p) =>
        (status === 'all' || p.status === status) &&
        (source === 'all' || p.source_type === source) &&
        (mode === 'all' || p.work_mode === mode) &&
        p.match_score >= minScore &&
        !(hideClosed && status === 'all' && p.status === 'closed') &&
        (!q || `${p.role_title} ${p.company} ${p.location} ${p.skills_required.join(' ')}`.toLowerCase().includes(q)),
    )
    if (sort === 'deadline') {
      const key = (p: Posting) => daysUntil(p.deadline) ?? (p.deadline === 'rolling' ? 9998 : 9999)
      return [...list].sort((a, b) => key(a) - key(b))
    }
    return list
  }, [all, status, source, mode, minScore, hideClosed, text, sort])

  if (!run && partial.length === 0) {
    return running ? null : (
      <section className="empty">
        <h2>No results yet</h2>
        <p>Fill in your profile and run a search. Results appear here as each posting is read.</p>
        <button type="button" className="primary" onClick={onEdit}>
          Go to search
        </button>
      </section>
    )
  }

  const counts = {
    open: all.filter((p) => p.status === 'open').length,
    closed: all.filter((p) => p.status === 'closed').length,
    unverified: all.filter((p) => p.status === 'unverified').length,
  }

  return (
    <div className="results-layout">
      <aside className="side" aria-label="Filters and run details">
        <section className="side-block">
          <h2>Filter</h2>
          <div className="field">
            <label htmlFor="f-text">Search in results</label>
            <input id="f-text" type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Company, skill, city" />
          </div>
          <div className="field">
            <label htmlFor="f-status">Status</label>
            <select id="f-status" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
              <option value="all">Any status</option>
              <option value="open">Open ({counts.open})</option>
              <option value="unverified">Not confirmed ({counts.unverified})</option>
              <option value="closed">Closed ({counts.closed})</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="f-source">Source</label>
            <select id="f-source" value={source} onChange={(e) => setSource(e.target.value as typeof source)}>
              <option value="all">Any source</option>
              {(Object.keys(SOURCE_LABEL) as SourceType[]).map((s) => (
                <option key={s} value={s}>
                  {SOURCE_LABEL[s]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="f-mode">Work mode</label>
            <select id="f-mode" value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
              <option value="all">Any</option>
              <option value="remote">Remote</option>
              <option value="hybrid">Hybrid</option>
              <option value="onsite">On-site</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="f-score">Lowest match: {minScore}</label>
            <input id="f-score" type="range" min={0} max={90} step={5} value={minScore} onChange={(e) => setMinScore(Number(e.target.value))} />
          </div>
          <label className="check">
            <input type="checkbox" checked={hideClosed} onChange={(e) => setHideClosed(e.target.checked)} /> Hide closed roles
          </label>
        </section>

        {run && run.gaps.length > 0 && (
          <section className="side-block">
            <h2>Skills worth learning</h2>
            <p className="muted">Missing most often among your best open matches.</p>
            <ul className="gaps">
              {run.gaps.map((g) => (
                <li key={g.skill}>
                  <span>{g.skill}</span>
                  <span className="muted">
                    {g.count} of {g.of} roles
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {run && (
          <section className="side-block">
            <h2>Where results came from</h2>
            <table className="coverage">
              <thead>
                <tr>
                  <th scope="col">Source</th>
                  <th scope="col">Leads</th>
                  <th scope="col">Roles</th>
                </tr>
              </thead>
              <tbody>
                {run.coverage.map((c) => (
                  <tr key={c.type}>
                    <th scope="row">{SOURCE_LABEL[c.type]}</th>
                    <td>{c.discovered}</td>
                    <td>{c.results}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="muted small-print">
              TinyFish calls: {run.usage.calls.search} searches, {run.usage.calls.fetch} page reads, {run.usage.calls.agent} agent runs. Cached reuse:{' '}
              {Object.values(run.usage.cacheHits).reduce((a, b) => a + b, 0)}.
            </p>
          </section>
        )}

        {run && run.failures.length > 0 && (
          <section className="side-block">
            <details>
              <summary>
                {run.failures.length} {run.failures.length === 1 ? 'source' : 'sources'} could not be read
              </summary>
              <ul className="failures">
                {run.failures.map((f, i) => (
                  <li key={`${f.source}-${i}`}>
                    <span className="fail-source">{f.company ?? f.source}</span>
                    <span>{f.reason}</span>
                  </li>
                ))}
              </ul>
            </details>
          </section>
        )}
      </aside>

      <section className="results" aria-labelledby="results-title">
        <div className="results-head">
          <div>
            <h1 id="results-title">
              {running && !run ? 'Early results' : `${all.length} ${all.length === 1 ? 'role' : 'roles'} found`}
            </h1>
            <p className="muted">
              {counts.open} confirmed open, {counts.unverified} not confirmed, {counts.closed} closed.
              {run ? ` Finished ${formatTime(run.finishedAt)}.` : ' Still checking the shortlist.'}
            </p>
          </div>
          <div className="head-actions">
            <label className="sort">
              Sort by{' '}
              <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                <option value="score">Best match</option>
                <option value="deadline">Closing soonest</option>
              </select>
            </label>
            {run && (
              <div className="exports" role="group" aria-label="Download results">
                <a href={exportUrl(run.runId, 'csv')} download>
                  CSV
                </a>
                <a href={exportUrl(run.runId, 'json')} download>
                  JSON
                </a>
                <a href={exportUrl(run.runId, 'ics')} download>
                  Deadlines (.ics)
                </a>
              </div>
            )}
          </div>
        </div>

        {run?.emptyReason && <p className="empty-reason">{run.emptyReason}</p>}

        {shown.length === 0 && all.length > 0 && <p className="empty-reason">No roles match these filters. Loosen one of them on the left.</p>}

        <div className="result-list">
          {shown.map((p, i) => (
            <ResultRow key={p.id} posting={p} rank={i + 1} tracked={trackedIds.has(p.id)} onTrack={onTrack} />
          ))}
        </div>
      </section>
    </div>
  )
}
