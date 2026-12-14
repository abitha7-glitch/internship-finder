import type { AgentActivity, Health, ProfileForm, RunResult, SourceFailure, StageState, Posting } from './types.ts'

/** Shape the server expects. Empty strings become missing values there. */
export function toRequestBody(p: ProfileForm) {
  return {
    mode: p.mode,
    skills: p.skills,
    roles: p.roles,
    degree: p.degree,
    gradYear: p.gradYear,
    resumeText: p.resumeText,
    companies: p.companies,
    preferences: p.preferences,
  }
}

export async function getHealth(): Promise<Health | null> {
  try {
    const res = await fetch('/api/health')
    return res.ok ? ((await res.json()) as Health) : null
  } catch {
    return null
  }
}

export interface SearchHandlers {
  onRun: (d: { runId: string; stages: { id: string; label: string }[] }) => void
  onStage: (d: Pick<StageState, 'id' | 'state' | 'summary'>) => void
  onLog: (d: { stage: string; message: string }) => void
  onAgent: (d: AgentActivity) => void
  onSourceFailed: (d: SourceFailure) => void
  onPartial: (d: { results: Posting[] }) => void
  onResult: (d: RunResult) => void
  onError: (message: string) => void
}

/**
 * POSTs the profile and reads the server-sent event stream as it arrives.
 * EventSource cannot POST, so the stream is parsed by hand.
 */
export async function runSearch(profile: ProfileForm, h: SearchHandlers, signal: AbortSignal) {
  let res: Response
  try {
    res = await fetch('/api/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(toRequestBody(profile)),
      signal,
    })
  } catch (err) {
    if ((err as Error).name !== 'AbortError') h.onError('Could not reach the server. Is `npm run dev` running?')
    return
  }
  if (!res.ok || !res.body) {
    const body = await res.json().catch(() => ({}))
    h.onError(body.error ?? `The server answered ${res.status}.`)
    return
  }

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  const dispatch = (block: string) => {
    let event = 'message'
    const data: string[] = []
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) event = line.slice(6).trim()
      else if (line.startsWith('data:')) data.push(line.slice(5).trimStart())
    }
    if (!data.length) return
    const payload = JSON.parse(data.join('\n'))
    switch (event) {
      case 'run': return h.onRun(payload)
      case 'stage': return h.onStage(payload)
      case 'log': return h.onLog(payload)
      case 'agent': return h.onAgent(payload)
      case 'source_failed': return h.onSourceFailed(payload)
      case 'partial': return h.onPartial(payload)
      case 'result': return h.onResult(payload)
      case 'error': return h.onError(payload.message)
    }
  }
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += value
      let idx
      while ((idx = buffer.indexOf('\n\n')) !== -1) {
        dispatch(buffer.slice(0, idx))
        buffer = buffer.slice(idx + 2)
      }
    }
  } catch (err) {
    if ((err as Error).name !== 'AbortError') h.onError('The connection to the server dropped before the search finished.')
  }
}

export async function rerank(runId: string, profile: ProfileForm): Promise<RunResult> {
  const res = await fetch(`/api/runs/${runId}/rerank`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(toRequestBody(profile)),
  })
  const body = await res.json()
  if (!res.ok) throw new Error(body.error ?? 'Re-ranking failed.')
  return body as RunResult
}

export const exportUrl = (runId: string, format: 'csv' | 'json' | 'ics') => `/api/runs/${runId}/export?format=${format}`
