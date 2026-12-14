import type { TrackStatus, TrackedRole } from '../types.ts'
import { deadlineText } from '../format.ts'

const STATUSES: TrackStatus[] = ['Saved', 'Applied', 'Interviewing', 'Offer', 'Rejected']

interface Props {
  roles: TrackedRole[]
  onChange: (roles: TrackedRole[]) => void
  onFind: () => void
}

function toCsv(roles: TrackedRole[]) {
  const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)
  const rows = [['company', 'role', 'status', 'deadline', 'note', 'link'].join(',')]
  for (const r of roles) rows.push([r.company, r.role_title, r.status, r.deadline, r.note, r.apply_url].map(esc).join(','))
  return rows.join('\r\n')
}

export function Tracker({ roles, onChange, onFind }: Props) {
  const update = (id: string, patch: Partial<TrackedRole>) => onChange(roles.map((r) => (r.id === id ? { ...r, ...patch } : r)))
  const download = () => {
    const url = URL.createObjectURL(new Blob([toCsv(roles)], { type: 'text/csv' }))
    const a = Object.assign(document.createElement('a'), { href: url, download: 'internship-tracker.csv' })
    a.click()
    URL.revokeObjectURL(url)
  }

  if (roles.length === 0) {
    return (
      <section className="empty">
        <h1>Your tracker is empty</h1>
        <p>Press Track on any result to keep it here with a status and a note. It stays in this browser.</p>
        <button type="button" className="primary" onClick={onFind}>
          Find internships
        </button>
      </section>
    )
  }

  const counts = STATUSES.map((s) => [s, roles.filter((r) => r.status === s).length] as const).filter(([, n]) => n > 0)

  return (
    <section className="tracker">
      <div className="results-head">
        <div>
          <h1>Tracker</h1>
          <p className="muted">{counts.map(([s, n]) => `${n} ${s.toLowerCase()}`).join(', ')}. Kept in this browser only.</p>
        </div>
        <button type="button" className="secondary" onClick={download}>
          Download CSV
        </button>
      </div>
      <div className="table-wrap">
        <table className="track-table">
          <thead>
            <tr>
              <th scope="col">Role</th>
              <th scope="col">Deadline</th>
              <th scope="col">Status</th>
              <th scope="col">Note</th>
              <th scope="col">
                <span className="visually-hidden">Remove</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {roles.map((r) => (
              <tr key={r.id}>
                <td>
                  <a href={r.apply_url} target="_blank" rel="noreferrer">
                    {r.role_title}
                  </a>
                  <div className="muted">{r.company}</div>
                </td>
                <td>{deadlineText(r.deadline)}</td>
                <td>
                  <select aria-label={`Status for ${r.role_title}`} value={r.status} onChange={(e) => update(r.id, { status: e.target.value as TrackStatus })}>
                    {STATUSES.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </td>
                <td>
                  <input aria-label={`Note for ${r.role_title}`} value={r.note} onChange={(e) => update(r.id, { note: e.target.value })} placeholder="Referral from…" />
                </td>
                <td>
                  <button type="button" className="text-button" onClick={() => onChange(roles.filter((x) => x.id !== r.id))}>
                    Remove
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
