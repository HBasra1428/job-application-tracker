import { ChatCircleTextIcon, ClockIcon, WarningIcon } from '@phosphor-icons/react'
import type { ReactNode } from 'react'
import { STATUS_LABEL, type Status } from './api'

/** Coloured dot plus the label: colour is never the only cue. */
export function StatusLabel({ status }: { status: Status }) {
  return (
    <span className="status">
      <span className={`dot dot-${status}`} aria-hidden="true" />
      {STATUS_LABEL[status]}
    </span>
  )
}

export function EventTag({ kind }: { kind: 'interview' | 'deadline' }) {
  return (
    <span className="tag">
      {kind === 'interview' ? <ChatCircleTextIcon /> : <ClockIcon />}
      {kind === 'interview' ? 'Interview' : 'Deadline'}
    </span>
  )
}

export function NoReplyFlag({ label = 'No reply 21d+' }: { label?: string }) {
  return (
    <span className="flag" title="No reply in 21+ days">
      <WarningIcon /> {label}
      {label !== 'No reply 21d+' && <span className="sr-only">, no reply in 21+ days</span>}
    </span>
  )
}

export function ErrorText({ error }: { error: unknown }) {
  if (!error) return null
  return (
    <p className="error" role="alert">
      {error instanceof Error ? error.message : String(error)}
    </p>
  )
}

export function Card({
  title,
  icon,
  children,
  actions,
  className = '',
}: {
  title?: string
  icon?: ReactNode
  children: ReactNode
  actions?: ReactNode
  className?: string
}) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <header className="card-header">
          {title && (
            <h2>
              {icon}
              {title}
            </h2>
          )}
          {actions}
        </header>
      )}
      {children}
    </section>
  )
}
