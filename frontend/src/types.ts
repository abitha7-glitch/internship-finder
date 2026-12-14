export type SearchMode = 'discover' | 'target' | 'hybrid'
export type WorkMode = 'any' | 'remote' | 'hybrid' | 'onsite'
export type Status = 'open' | 'closed' | 'unverified'
export type SourceType = 'official_career_site' | 'employer_ats' | 'job_platform' | 'other'

export interface ProfileForm {
  mode: SearchMode
  skills: string[]
  roles: string
  degree: string
  gradYear: string
  resumeText: string
  companies: string
  preferences: {
    location: string
    workMode: WorkMode
    minDurationMonths: string
    minStipendMonthly: string
    domains: string
  }
}

export interface Posting {
  id: string
  search_mode: SearchMode
  company: string
  role_title: string
  source_type: SourceType
  source_platform: string | null
  source_url: string
  source_domain: string
  location: string
  locations: string[]
  work_mode: 'remote' | 'hybrid' | 'onsite' | 'not stated'
  duration: string
  stipend: string
  eligibility: string[]
  skills_required: string[]
  responsibilities: string[]
  deadline: string
  deadline_as_written: string | null
  posted_date: string
  apply_url: string
  preferred_source: string
  all_source_urls: string[]
  retrieved_at: string
  found_by: 'discover' | 'target'
  target_company: string | null
  via_agent: boolean
  match_score: number
  match_rationale: string
  matched_skills: string[]
  related_skills: string[]
  missing_skills: string[]
  score_breakdown: Record<string, number>
  flags: string[]
  status: Status
  status_reason: string
  confidence: number
  verified_at: string | null
}

export interface Coverage {
  type: SourceType
  label: string
  discovered: number
  results: number
}

export interface SourceFailure {
  source: string
  reason: string
  company: string | null
  at: string
}

export interface RunResult {
  runId: string
  mode: SearchMode
  results: Posting[]
  coverage: Coverage[]
  gaps: { skill: string; count: number; of: number }[]
  failures: SourceFailure[]
  usage: { calls: Record<string, number>; cacheHits: Record<string, number> }
  emptyReason: string | null
  finishedAt: string
}

export interface StageState {
  id: string
  label: string
  state: 'waiting' | 'running' | 'done' | 'failed'
  summary?: string
}

export interface AgentActivity {
  company: string
  url: string
  state: 'started' | 'progress' | 'watch' | 'done' | 'failed' | 'blocked'
  message?: string
  streamingUrl?: string
}

export interface Health {
  ok: boolean
  tinyfishConfigured: boolean
  budgets: { searchQueries: number; detailPages: number; agentRuns: number; verifyTopN: number }
}

export type TrackStatus = 'Saved' | 'Applied' | 'Interviewing' | 'Offer' | 'Rejected'

export interface TrackedRole {
  id: string
  company: string
  role_title: string
  apply_url: string
  deadline: string
  status: TrackStatus
  note: string
  savedAt: string
}
