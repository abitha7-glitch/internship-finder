import { useCallback, useEffect, useRef, useState } from 'react'
import type { AgentActivity, Health, Posting, ProfileForm, RunResult, StageState, TrackedRole } from './types.ts'
import { getHealth, rerank, runSearch } from './api.ts'
import { loadProfile, loadTracker, saveProfile, saveTracker } from './storage.ts'
import { SearchForm } from './components/SearchForm.tsx'
import { RunProgress } from './components/RunProgress.tsx'
import { Results } from './components/Results.tsx'
import { Tracker } from './components/Tracker.tsx'
import { HowItWorks } from './components/HowItWorks.tsx'

type View = 'search' | 'results' | 'tracker' | 'how'
const VIEWS: View[] = ['search', 'results', 'tracker', 'how']

const EMPTY_PROFILE: ProfileForm = {
  mode: 'hybrid',
  skills: [],
  roles: '',
  degree: '',
  gradYear: '',
  resumeText: '',
  companies: '',
  preferences: { location: '', workMode: 'any', minDurationMonths: '', minStipendMonthly: '', domains: '' },
}

function viewFromHash(): View {
  const v = window.location.hash.replace('#/', '') as View
  return VIEWS.includes(v) ? v : 'search'
}

export default function App() {
  const [view, setView] = useState<View>(viewFromHash)
  const [health, setHealth] = useState<Health | null>(null)
  const [profile, setProfile] = useState<ProfileForm>(() => {
    const saved = loadProfile()
    return saved ? { ...EMPTY_PROFILE, ...saved, preferences: { ...EMPTY_PROFILE.preferences, ...saved.preferences } } : EMPTY_PROFILE
  })
  const [running, setRunning] = useState(false)
  const [stages, setStages] = useState<StageState[]>([])
  const [log, setLog] = useState<string[]>([])
  const [agents, setAgents] = useState<AgentActivity[]>([])
  const [failureCount, setFailureCount] = useState(0)
  const [partial, setPartial] = useState<Posting[]>([])
  const [run, setRun] = useState<RunResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tracker, setTracker] = useState<TrackedRole[]>(loadTracker)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    getHealth().then(setHealth)
    const onHash = () => setView(viewFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => saveTracker(tracker), [tracker])

  const go = useCallback((v: View) => {
    window.location.hash = `/${v}`
    setView(v)
    window.scrollTo({ top: 0 })
  }, [])

  const start = async () => {
    setError(null)
    saveProfile(profile)
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setRunning(true)
    setStages([])
    setLog([])
    setAgents([])
    setFailureCount(0)
    setPartial([])
    setRun(null)
    let switched = false

    await runSearch(
      profile,
      {
        onRun: (d) => {
          setStages(d.stages.map((s) => ({ ...s, state: 'waiting' })))
          if (!switched) {
            switched = true
            go('results')
          }
        },
        onStage: (d) => setStages((prev) => prev.map((s) => (s.id === d.id ? { ...s, state: d.state, summary: d.summary } : s))),
        onLog: (d) => setLog((prev) => [...prev.slice(-30), d.message]),
        onAgent: (d) => setAgents((prev) => [...prev, d]),
        onSourceFailed: () => setFailureCount((n) => n + 1),
        onPartial: (d) => setPartial(d.results),
        onResult: (d) => setRun(d),
        onError: (message) => {
          setError(message)
          if (!switched) return
          go('search')
        },
      },
      controller.signal,
    )
    setRunning(false)
  }

  const cancel = () => {
    abortRef.current?.abort()
    setRunning(false)
    setStages((prev) => prev.map((s) => (s.state === 'running' ? { ...s, state: 'failed', summary: 'Stopped' } : s)))
  }

  const rescore = async () => {
    if (!run) return
    setError(null)
    try {
      setRun(await rerank(run.runId, profile))
      saveProfile(profile)
      go('results')
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const track = (p: Posting) =>
    setTracker((prev) =>
      prev.some((r) => r.id === p.id)
        ? prev
        : [...prev, { id: p.id, company: p.company, role_title: p.role_title, apply_url: p.apply_url, deadline: p.deadline, status: 'Saved', note: '', savedAt: new Date().toISOString() }],
    )

  const resultCount = run?.results.length ?? partial.length

  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="topbar">
        <div className="topbar-inner">
          <a className="wordmark" href="#/search" onClick={() => go('search')}>
            <svg width="22" height="22" viewBox="0 0 32 32" aria-hidden="true">
              <rect width="32" height="32" rx="6" fill="currentColor" />
              <rect x="6" y="17" width="20" height="7" rx="1.5" fill="#f7e36b" transform="rotate(-4 16 20)" />
              <path d="M9 11h14M9 15h9" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
            </svg>
            Internship Finder
          </a>
          <nav aria-label="Main">
            <ul>
              {(
                [
                  ['search', 'Search'],
                  ['results', resultCount ? `Results (${resultCount})` : 'Results'],
                  ['tracker', tracker.length ? `Tracker (${tracker.length})` : 'Tracker'],
                  ['how', 'How it works'],
                ] as [View, string][]
              ).map(([v, label]) => (
                <li key={v}>
                  <a href={`#/${v}`} aria-current={view === v ? 'page' : undefined} onClick={() => go(v)}>
                    {label}
                    {v === 'results' && running && <span className="pulse" aria-label="search running" />}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </header>

      {health && !health.tinyfishConfigured && (
        <p className="banner" role="status">
          The server has no TinyFish API key, so searches are switched off. Add TINYFISH_API_KEY to the .env file and restart the server.
        </p>
      )}
      {health === null && (
        <p className="banner" role="status">
          The API server is not answering. Start it with <code>npm run dev</code> from the project folder.
        </p>
      )}

      <main id="main" className={`page page-${view}`}>
        {view === 'search' && (
          <SearchForm value={profile} onChange={setProfile} onSubmit={start} onRerank={rescore} canRerank={Boolean(run) && !running} busy={running} health={health} error={error} />
        )}
        {view === 'results' && (
          <>
            {(running || stages.length > 0) && (!run || running) && (
              <RunProgress stages={stages} log={log} agents={agents} failures={failureCount} running={running} onCancel={cancel} />
            )}
            {error && !running && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <Results run={run} partial={partial} running={running} trackedIds={new Set(tracker.map((t) => t.id))} onTrack={track} onEdit={() => go('search')} />
          </>
        )}
        {view === 'tracker' && <Tracker roles={tracker} onChange={setTracker} onFind={() => go('search')} />}
        {view === 'how' && <HowItWorks />}
      </main>

      <footer className="footer">
        <p>
          Built on <a href="https://tinyfish.ai" target="_blank" rel="noreferrer">TinyFish</a> for the TinyFish × GDG on Campus VIT Build Day. Read-only: it never applies or signs in for you.
        </p>
      </footer>
    </>
  )
}
