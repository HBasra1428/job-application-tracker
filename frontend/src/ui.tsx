import type { CSSProperties, ReactNode } from 'react'
import { STATUS_LABEL, type Status } from './api'

const STAGE: Partial<Record<Status, number>> = { saved: 0, applied: 1, assessment: 2, interview: 3, offer: 4 }

/** The status word plus a checklist of how far along it is. The ticks are decoration; the word carries the meaning. */
export function StatusLabel({ status }: { status: Status }) {
  const stage = STAGE[status]
  return (
    <span className={`status status-${status}`}>
      {stage === undefined ? (
        <span className="cross" aria-hidden="true">
          ✕
        </span>
      ) : (
        <span className="ticks" aria-hidden="true">
          {[1, 2, 3, 4].map((i) => (
            <i key={i} className={i <= stage ? 'on' : undefined} />
          ))}
        </span>
      )}
      {STATUS_LABEL[status]}
    </span>
  )
}

const PEN = {
  circle: 'M10 3 C 45 -1, 92 1, 97 9 C 101 17, 62 21, 28 19 C 4 17, -2 9, 9 4 C 22 0, 34 1, 44 2',
  underline: 'M2 15 C 28 10, 55 18, 98 11',
  strike: 'M1 11 C 30 8, 62 13, 99 9',
}

/** A hand-drawn pen mark over its text (decoration only; the words carry the meaning). */
export function Pen({ kind, delay = 0, children }: { kind: keyof typeof PEN; delay?: number; children: ReactNode }) {
  return (
    <span className={`pen pen-${kind}`} style={{ '--d': `${delay}ms` } as CSSProperties}>
      {children}
      <svg aria-hidden="true" viewBox="0 0 100 20" preserveAspectRatio="none">
        <path d={PEN[kind]} pathLength={1} />
      </svg>
    </span>
  )
}

export function NoReplyFlag({ days }: { days: number | null }) {
  return <mark className="hl small">quiet for {days ?? 21} days</mark>
}

export function ErrorText({ error }: { error: unknown }) {
  if (!error) return null
  return (
    <p className="error" role="alert">
      {error instanceof Error ? error.message : String(error)}
    </p>
  )
}

export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="section">
      <div className="section-head">
        <h2>{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  )
}
