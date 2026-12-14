import type { ProfileForm, TrackedRole } from './types.ts'

// Browser storage can be unavailable (private windows, blocked cookies), so
// every read and write is guarded and the app keeps working without it.
function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* storage unavailable: keep the in-memory state only */
  }
}

const TRACKER_KEY = 'internship-finder:tracker:v1'
const PROFILE_KEY = 'internship-finder:profile:v1'

export const loadTracker = () => read<TrackedRole[]>(TRACKER_KEY, [])
export const saveTracker = (roles: TrackedRole[]) => write(TRACKER_KEY, roles)

// The resume text is deliberately not saved between visits.
export const loadProfile = () => read<Partial<ProfileForm> | null>(PROFILE_KEY, null)
export const saveProfile = (p: ProfileForm) => write(PROFILE_KEY, { ...p, resumeText: '' })
