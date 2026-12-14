import type { SourceType, Status, WorkMode } from './types.ts'

const dateFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const timeFmt = new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })

export const isIsoDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s)

export function formatDate(iso: string) {
  return isIsoDate(iso) ? dateFmt.format(new Date(`${iso}T00:00:00Z`)) : iso
}

export function formatTime(iso: string | null) {
  return iso ? timeFmt.format(new Date(iso)) : ''
}

export function daysUntil(iso: string, now = new Date()) {
  if (!isIsoDate(iso)) return null
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((Date.parse(`${iso}T00:00:00Z`) - today) / 86_400_000)
}

export function deadlineText(deadline: string) {
  if (deadline === 'rolling') return 'Rolling applications'
  if (deadline === 'not stated') return 'Deadline not stated'
  const d = daysUntil(deadline)
  if (d === null) return deadline
  if (d < 0) return `Closed ${formatDate(deadline)}`
  if (d === 0) return `Closes today`
  if (d === 1) return `Closes tomorrow`
  return `Closes ${formatDate(deadline)}, in ${d} days`
}

export const SOURCE_LABEL: Record<SourceType, string> = {
  official_career_site: 'Official careers page',
  employer_ats: 'Employer job board',
  job_platform: 'Job platform',
  other: 'Other page',
}

export const STATUS_LABEL: Record<Status, string> = {
  open: 'Open',
  closed: 'Closed',
  unverified: 'Not confirmed',
}

export const WORK_MODE_LABEL: Record<WorkMode | 'not stated', string> = {
  any: 'Any',
  remote: 'Remote',
  hybrid: 'Hybrid',
  onsite: 'On-site',
  'not stated': 'Work mode not stated',
}
