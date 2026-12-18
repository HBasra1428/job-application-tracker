import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api, daysSince, STATUS_LABEL, STATUSES, useApiMutation, useMe, usePendingEmails, type Dashboard } from '../api'
import { ErrorText, Pen, Section } from '../ui'

const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine']

function relativeDay(iso: string): string {
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const d = new Date(iso)
  const diff = Math.round((day(d) - day(new Date())) / 86_400_000)
  if (diff === 0) return 'today'
  if (diff === 1) return 'tomorrow'
  return `on ${d.toLocaleDateString(undefined, { weekday: 'long' })}`
}

function shortDay(iso: string): string {
  const d = new Date(iso)
  return `${d.toLocaleDateString(undefined, { weekday: 'short' })} ${d.getDate()}`
}

function time(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
}

export default function TodayPage() {
  const { data, error } = useQuery({ queryKey: ['dashboard'], queryFn: () => api<Dashboard>('/dashboard') })
  const toReview = usePendingEmails().data?.length ?? 0
  const readOnly = useMe().data?.is_demo
  const [today] = useState(() =>
    new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }),
  )
  const markGhosted = useApiMutation((id: number) =>
    api(`/applications/${id}/status`, 'POST', { to_status: 'ghosted' }),
  )

  if (error) return <ErrorText error={error} />
  if (!data) return <p className="loading">Loading…</p>

  const next = data.upcoming[0]
  const stale = [...data.likely_ghosted].sort(
    (a, b) => (daysSince(b.last_status_change) ?? 0) - (daysSince(a.last_status_change) ?? 0),
  )
  const quietest = stale[0]
  const rate = data.response_rate === null ? null : `${Math.round(data.response_rate * 100)}%`

  return (
    <div className="page">
      <header className="band band-tall">
        <p className="dateline">{today}</p>
        <h1 className="brief" data-testid="brief">
          {data.total === 0 && 'Nothing in your notebook yet.'}
          {data.total > 0 && !next && !toReview && !quietest && 'Nothing needs you today.'}
          {next && (
            <>
              {next.kind === 'interview' ? 'Interview with ' : 'Deadline for '}
              <Link to={`/applications/${next.application_id}`}>{next.company}</Link> {relativeDay(next.at)}
              {data.upcoming.length > 1 &&
                `, and ${(WORDS[data.upcoming.length - 1] ?? data.upcoming.length - 1).toString().toLowerCase()} more date${data.upcoming.length > 2 ? 's' : ''} this week`}
              .{' '}
            </>
          )}
          {toReview > 0 && (
            <>
              <Link to="/inbox">
                <Pen kind="circle" delay={300}>
                  {WORDS[toReview] ?? toReview} email{toReview > 1 ? 's' : ''}
                </Pen>{' '}
                to look at
              </Link>
              {quietest ? ', and ' : '.'}
            </>
          )}
          {quietest && (
            <>
              <Link to={`/applications/${quietest.id}`}>
                <Pen kind="underline" delay={800}>
                  {quietest.company}
                </Pen>
              </Link>{' '}
              has gone quiet for {daysSince(quietest.last_status_change)} days.
            </>
          )}
        </h1>
        {data.total === 0 && (
          <p className="brief-next">
            <Link to="/applications">Add the first application you're working on</Link>
          </p>
        )}
      </header>

      <div className="page reading">
        {data.upcoming.length > 0 && (
          <Section title="Coming up">
            <ul className="entries upcoming">
              {data.upcoming.map((e) => (
                <li key={e.id}>
                  <span className="when">{shortDay(e.at)}</span>
                  <span className="soft">{e.kind === 'interview' ? 'Interview' : 'Deadline'}</span>
                  <Link to={`/applications/${e.application_id}`} className="who">
                    {e.company}, <span className="role">{e.role}</span>
                  </Link>
                  <span className="soft">
                    {time(e.at)}
                    {e.notes && `, ${e.notes}`}
                  </span>
                </li>
              ))}
            </ul>
          </Section>
        )}

        {stale.length > 0 && (
          <Section title="Needs a nudge">
            <p className="soft small">No reply in three weeks or more. Follow up, or mark them ghosted.</p>
            <ul className="entries nudge">
              {stale.map((a) => (
                <li key={a.id}>
                  <Link to={`/applications/${a.id}`} className="who">
                    {a.company}, <span className="role">{a.role}</span>
                  </Link>
                  <mark className="hl small">quiet for {daysSince(a.last_status_change)} days</mark>
                  {!readOnly && (
                    <button className="quiet small" onClick={() => markGhosted.mutate(a.id)}>
                      Mark ghosted
                    </button>
                  )}
                </li>
              ))}
            </ul>
            <ErrorText error={markGhosted.error} />
          </Section>
        )}

        {data.total > 0 && (
          <Section title="Where things stand">
            <nav className="standing" aria-label="Applications by status">
              {STATUSES.map((s) => (
                <Link key={s} to={`/applications?status=${s}`} className={data.counts[s] ? undefined : 'zero'}>
                  <span className="stage">{STATUS_LABEL[s]}</span>
                  <span className="n">{data.counts[s]}</span>
                </Link>
              ))}
            </nav>
            {rate && (
              <p className="rate">
                <strong data-testid="response-rate">{rate}</strong> of the applications you sent have had a reply.
              </p>
            )}
          </Section>
        )}
      </div>
    </div>
  )
}
