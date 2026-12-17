import { CalendarBlankIcon, HourglassIcon } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { api, daysSince, fmtDateTime, STATUS_LABEL, STATUSES, useApiMutation, useMe, type Dashboard } from '../api'
import { Card, ErrorText, EventTag, StatusLabel } from '../ui'

export default function DashboardPage() {
  const { data, error } = useQuery({ queryKey: ['dashboard'], queryFn: () => api<Dashboard>('/dashboard') })
  const readOnly = useMe().data?.is_demo
  const markGhosted = useApiMutation((id: number) =>
    api(`/applications/${id}/status`, 'POST', { to_status: 'ghosted' }),
  )

  if (error) return <ErrorText error={error} />
  if (!data) return <p className="loading">Loading…</p>

  const rate = data.response_rate === null ? '—' : `${Math.round(data.response_rate * 100)}%`

  return (
    <div className="stack">
      <h1>Dashboard</h1>
      <div className="kpis">
        <Kpi value={data.total} label="Applications" />
        <Kpi value={<span data-testid="response-rate">{rate}</span>} label="Response rate" />
        <Kpi value={data.upcoming.length} label="Upcoming this week" />
        <Kpi
          value={data.likely_ghosted.length}
          label="No reply in 21+ days"
          attention={data.likely_ghosted.length > 0}
        />
      </div>

      <Card title="Pipeline">
        {data.total === 0 ? (
          <p className="muted">
            No applications yet. <Link to="/applications">Add your first one</Link>.
          </p>
        ) : (
          <>
            {/* Mouse shortcut only: the tiles below are the accessible version of the same links. */}
            <div className="pipeline" aria-hidden="true">
              {STATUSES.filter((s) => data.counts[s] > 0).map((s) => (
                <Link
                  key={s}
                  to={`/applications?status=${s}`}
                  tabIndex={-1}
                  className={`seg-${s}`}
                  style={{ flexGrow: data.counts[s] }}
                  title={`${STATUS_LABEL[s]}: ${data.counts[s]}`}
                />
              ))}
            </div>
            <div className="tiles">
              {STATUSES.map((s) => (
                <Link
                  key={s}
                  to={`/applications?status=${s}`}
                  className="tile"
                  aria-label={`${STATUS_LABEL[s]}: ${data.counts[s]}`}
                >
                  <StatusLabel status={s} />
                  <strong>{data.counts[s]}</strong>
                </Link>
              ))}
            </div>
          </>
        )}
      </Card>

      <div className="grid-2">
        <Card title="Upcoming this week" icon={<CalendarBlankIcon />}>
          {data.upcoming.length === 0 ? (
            <p className="muted">Nothing in the next 7 days.</p>
          ) : (
            <ul className="list">
              {data.upcoming.map((e) => (
                <li key={e.id}>
                  <DateCol iso={e.at} />
                  <div className="grow">
                    <Link to={`/applications/${e.application_id}`}>
                      {e.company} — {e.role}
                    </Link>
                    <div className="muted small">
                      {fmtDateTime(e.at)}
                      {e.notes && ` · ${e.notes}`}
                    </div>
                  </div>
                  <EventTag kind={e.kind} />
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="No reply in 21+ days" icon={<HourglassIcon />}>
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
                    <div className="muted small num">{daysSince(a.last_status_change)} days since last update</div>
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

function Kpi({ value, label, attention }: { value: ReactNode; label: string; attention?: boolean }) {
  return (
    <div className={`kpi${attention ? ' attention' : ''}`}>
      <span className="kpi-value">{value}</span>
      <span className="kpi-label">{label}</span>
    </div>
  )
}

function DateCol({ iso }: { iso: string }) {
  const d = new Date(iso)
  return (
    <div className="date-col" aria-hidden="true">
      <span>{d.toLocaleDateString(undefined, { weekday: 'short' })}</span>
      <strong>{d.getDate()}</strong>
    </div>
  )
}
