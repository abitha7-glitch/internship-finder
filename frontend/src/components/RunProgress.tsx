import type { AgentActivity, StageState } from '../types.ts'

interface Props {
  stages: StageState[]
  log: string[]
  agents: AgentActivity[]
  failures: number
  running: boolean
  onCancel: () => void
}

const STATE_TEXT: Record<StageState['state'], string> = {
  waiting: 'Waiting',
  running: 'Working',
  done: 'Done',
  failed: 'Failed',
}

export function RunProgress({ stages, log, agents, failures, running, onCancel }: Props) {
  // Latest state per agent target, so each careers page shows one line.
  const byUrl = new Map<string, AgentActivity & { watch?: string }>()
  for (const a of agents) {
    const prev = byUrl.get(a.url)
    byUrl.set(a.url, { ...prev, ...a, watch: a.streamingUrl ?? prev?.watch, message: a.message ?? prev?.message })
  }

  return (
    <section className="progress" aria-live="polite" aria-busy={running}>
      <div className="progress-head">
        <h2>{running ? 'Searching the live web' : 'Search finished'}</h2>
        {running && (
          <button type="button" className="text-button" onClick={onCancel}>
            Stop search
          </button>
        )}
      </div>
      <ol className="stages">
        {stages.map((s) => (
          <li key={s.id} className={`stage is-${s.state}`}>
            <span className="stage-label">{s.label}</span>
            <span className="stage-state">{s.summary ?? STATE_TEXT[s.state]}</span>
          </li>
        ))}
      </ol>
      {byUrl.size > 0 && (
        <div className="agents">
          <h3>Browser agent</h3>
          <ul>
            {[...byUrl.values()].map((a) => (
              <li key={a.url}>
                <strong>{a.company}</strong> {a.message ?? (a.state === 'started' ? 'Opening the careers page' : a.state)}
                {a.watch && a.state !== 'done' && (
                  <>
                    {' '}
                    <a href={a.watch} target="_blank" rel="noreferrer">
                      Watch it work
                    </a>
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {log.length > 0 && (
        <ul className="log">
          {log.slice(-5).map((l, i) => (
            <li key={`${i}-${l}`}>{l}</li>
          ))}
        </ul>
      )}
      {failures > 0 && <p className="progress-fail">{failures === 1 ? 'One source could not be read.' : `${failures} sources could not be read.`} They are listed with the results.</p>}
    </section>
  )
}
