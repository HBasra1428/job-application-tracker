import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import {
  api,
  daysSince,
  fmtDateTime,
  STATUS_LABEL,
  STATUSES,
  useApiMutation,
  useMe,
  type Dashboard,
} from '../api'
import { Card, ErrorText } from '../ui'

export default function DashboardPage() {
  const { data, error } = useQuery({ queryKey: ['dashboard'], queryFn: () => api<Dashboard>('/dashboard') })
  const readOnly = useMe().data?.is_demo
  const markGhosted = useApiMutation((id: number) => api(`/applications/${id}/status`, 'POST', { to_status: 'ghosted' }))

  if (error) return <ErrorText error={error} />
  if (!data) return <p className="loading">Loading…</p>

  return (
    <div className="stack">
      <h1>Dashboard</h1>
      <div className="stats">
        <div className="stat">
          <span className="stat-value">{data.total}</span>
          <span className="stat-label">Applications</span>
        </div>
        <div className="stat">
          <span className="stat-value" data-testid="response-rate">
            {data.response_rate === null ? '—' : `${Math.round(data.response_rate * 100)}%`}
          </span>
          <span className="stat-label">Response rate</span>
        </div>
        {STATUSES.map((s) => (
          <Link key={s} to={`/applications?status=${s}`} className={`stat stat-${s}`} aria-label={`${STATUS_LABEL[s]}: ${data.counts[s]}`}>
            <span className="stat-value">{data.counts[s]}</span>
            <span className="stat-label">{STATUS_LABEL[s]}</span>
          </Link>
        ))}
      </div>

      <div className="grid-2">
        <Card title="Upcoming this week">
          {data.upcoming.length === 0 ? (
            <p className="muted">Nothing in the next 7 days.</p>
          ) : (
            <ul className="list">
              {data.upcoming.map((e) => (
                <li key={e.id}>
                  <span className={`pill pill-${e.kind}`}>{e.kind === 'interview' ? 'Interview' : 'Deadline'}</span>
                  <div>
                    <Link to={`/applications/${e.application_id}`}>
                      {e.company} — {e.role}
                    </Link>
                    <div className="muted small">
                      {fmtDateTime(e.at)}
                      {e.notes && ` · ${e.notes}`}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="No reply in 21+ days">
          {data.likely_ghosted.length === 0 ? (
            <p className="muted">Nothing stale. Nice.</p>
          ) : (
            <ul className="list">
              {data.likely_ghosted.map((a) => (
                <li key={a.id}>
                  <div className="grow">
                    <Link to={`/applications/${a.id}`}>
                      {a.company} — {a.role}
                    </Link>
                    <div className="muted small">{daysSince(a.last_status_change)} days since last update</div>
                  </div>
                  {!readOnly && (
                    <button className="secondary small" onClick={() => markGhosted.mutate(a.id)}>
                      Mark ghosted
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          <ErrorText error={markGhosted.error} />
        </Card>
      </div>
    </div>
  )
}
