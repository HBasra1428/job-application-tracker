import type { ReactNode } from 'react'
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
