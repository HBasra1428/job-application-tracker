import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

export type Status = 'saved' | 'applied' | 'assessment' | 'interview' | 'offer' | 'rejected' | 'ghosted'
export type EmailType = 'confirmation' | 'assessment' | 'interview' | 'rejection' | 'offer' | 'not_job'
export type ReviewState = 'pending' | 'auto_applied' | 'confirmed' | 'dismissed' | 'ignored'

export const STATUSES: Status[] = ['saved', 'applied', 'assessment', 'interview', 'offer', 'rejected', 'ghosted']
export const STATUS_LABEL: Record<Status, string> = {
  saved: 'Saved',
  applied: 'Applied',
  assessment: 'OA / Assessment',
  interview: 'Interview',
  offer: 'Offer',
  rejected: 'Rejected',
  ghosted: 'Ghosted',
}
export const EMAIL_TYPES: EmailType[] = ['confirmation', 'assessment', 'interview', 'rejection', 'offer', 'not_job']
export const EMAIL_TYPE_LABEL: Record<EmailType, string> = {
  confirmation: 'Application confirmation',
  assessment: 'Assessment / OA',
  interview: 'Interview invite',
  rejection: 'Rejection',
  offer: 'Offer',
  not_job: 'Not job-related',
}

export interface User {
  id: number
  email: string
  is_demo: boolean
}

export interface Application {
  id: number
  company: string
  role: string
  posting_url: string | null
  location: string | null
  applied_on: string | null
  current_status: Status
  notes: string | null
  updated_at: string
  last_status_change: string | null
  likely_ghosted: boolean
}

export interface StatusEvent {
  id: number
  from_status: Status | null
  to_status: Status
  source: 'manual' | 'email'
  email_id: number | null
  occurred_at: string
}

export interface TrackerEvent {
  id: number
  application_id: number
  kind: 'deadline' | 'interview'
  at: string
  notes: string | null
}

export interface ApplicationDetail extends Application {
  status_events: StatusEvent[]
  events: TrackerEvent[]
  allowed_transitions: Status[]
}

export interface Dashboard {
  total: number
  counts: Record<Status, number>
  response_rate: number | null
  likely_ghosted: Application[]
  upcoming: (TrackerEvent & { company: string; role: string })[]
}

export interface Email {
  id: number
  sender: string
  subject: string
  body: string
  received_at: string
  parsed_type: EmailType
  confidence: number
  matched_application_id: number | null
  review_state: ReviewState
  suggestion: { company: string | null; role: string | null }
  duplicate: boolean
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!res.ok) {
    const data = await res.json().catch(() => null)
    const detail = data?.detail
    // FastAPI sends a string for our errors and a list of field errors for validation failures.
    const message = typeof detail === 'string' ? detail : (detail?.[0]?.msg ?? res.statusText)
    throw new ApiError(res.status, message)
  }
  return (res.status === 204 ? undefined : await res.json()) as T
}

export function useMe() {
  return useQuery({ queryKey: ['me'], queryFn: () => api<User>('/auth/me') })
}

/** Emails waiting for review: the header count and the Today brief share this cached query. */
export function usePendingEmails(enabled = true) {
  return useQuery({
    queryKey: ['emails', 'pending'],
    queryFn: () => api<Email[]>('/emails?review_state=pending'),
    enabled,
  })
}

/** A mutation that refreshes every query on success: the data set is small, so simple beats precise. */
export function useApiMutation<TVars, TResult = unknown>(fn: (vars: TVars) => Promise<TResult>) {
  const qc = useQueryClient()
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries() })
}

/** "2026-12-01" is a calendar date: parse it as local midnight, not UTC (which shows the day before in Calgary). */
export function fmtDate(value: string | null): string {
  if (!value) return '—'
  const date = new Date(value.length === 10 ? `${value}T00:00` : value)
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

export function fmtDateTime(value: string): string {
  return new Date(value).toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function daysSince(value: string | null): number | null {
  return value ? Math.floor((Date.now() - new Date(value).getTime()) / 86_400_000) : null
}

/** Turns a submitted form into a plain object of its non-empty fields. */
export function formValues(form: HTMLFormElement): Record<string, string> {
  const values: Record<string, string> = {}
  new FormData(form).forEach((value, key) => {
    if (typeof value === 'string' && value.trim() !== '') values[key] = value.trim()
  })
  return values
}
