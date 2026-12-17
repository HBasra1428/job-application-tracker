import { ArrowLeftIcon, CalendarBlankIcon, PencilSimpleIcon, TrashIcon } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useState, type CSSProperties, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  api,
  fmtDate,
  fmtDateTime,
  STATUS_LABEL,
  STATUSES,
  useApiMutation,
  useMe,
  type ApplicationDetail,
  type Status,
  formValues,
} from '../api'
import { Card, ErrorText, EventTag, NoReplyFlag, StatusLabel } from '../ui'
import { ApplicationFields } from './Applications'

const OPTIONAL_FIELDS = ['posting_url', 'location', 'applied_on', 'notes']

export default function ApplicationDetailPage() {
  const id = Number(useParams().id)
  const navigate = useNavigate()
  const readOnly = useMe().data?.is_demo
  const [editing, setEditing] = useState(false)
  const { data: app, error } = useQuery({
    queryKey: ['application', id],
    queryFn: () => api<ApplicationDetail>(`/applications/${id}`),
  })

  const setStatus = useApiMutation((body: { to_status: Status; override?: boolean }) =>
    api(`/applications/${id}/status`, 'POST', body),
  )
  const update = useApiMutation((body: Record<string, string | null>) => api(`/applications/${id}`, 'PATCH', body))
  const remove = useApiMutation(() => api(`/applications/${id}`, 'DELETE'))
  const addEvent = useApiMutation((body: Record<string, string>) => api(`/applications/${id}/events`, 'POST', body))
  const removeEvent = useApiMutation((eventId: number) => api(`/events/${eventId}`, 'DELETE'))

  if (error) return <ErrorText error={error} />
  if (!app) return <p className="loading">Loading…</p>

  function saveEdit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const values: Record<string, string | null> = formValues(e.currentTarget)
    for (const key of OPTIONAL_FIELDS) values[key] ??= null // a cleared field should clear the value
    update.mutate(values, { onSuccess: () => setEditing(false) })
  }

  function submitOverride(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const to = formValues(e.currentTarget).to_status as Status
    if (confirm(`Force status to ${STATUS_LABEL[to]}? This skips the normal pipeline rules.`)) {
      setStatus.mutate({ to_status: to, override: true })
    }
  }

  function submitEvent(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const values = formValues(form)
    // datetime-local is the user's local time; send it as an absolute instant.
    addEvent.mutate({ ...values, at: new Date(values.at).toISOString() }, { onSuccess: () => form.reset() })
  }

  function deleteApp() {
    if (confirm(`Delete ${app!.company} — ${app!.role} and its whole history? This can't be undone.`)) {
      remove.mutate(undefined, { onSuccess: () => navigate('/applications') })
    }
  }

  return (
    <div className="stack">
      <Link to="/applications" className="back">
        <ArrowLeftIcon /> All applications
      </Link>
      <div className="page-header">
        <div>
          <h1>{app.company}</h1>
          <p className="subtitle">
            {app.role} <StatusLabel status={app.current_status} />
            {app.likely_ghosted && <NoReplyFlag />}
          </p>
        </div>
        {!readOnly && (
          <div className="row">
            <button className="secondary" onClick={() => setEditing(!editing)}>
              {editing ? (
                'Cancel edit'
              ) : (
                <>
                  <PencilSimpleIcon /> Edit
                </>
              )}
            </button>
            <span className="divider" aria-hidden="true" />
            <button className="danger" onClick={deleteApp}>
              <TrashIcon /> Delete
            </button>
          </div>
        )}
      </div>
      <ErrorText error={remove.error} />

      <div className="detail-grid">
        <div className="stack">
          {editing ? (
            <Card title="Edit details">
              <form className="form-grid" onSubmit={saveEdit}>
                <ApplicationFields app={app} />
                <div className="form-actions">
                  <ErrorText error={update.error} />
                  <button type="submit" disabled={update.isPending}>
                    Save changes
                  </button>
                </div>
              </form>
            </Card>
          ) : (
            <Card>
              <dl className="details">
                <dt>Applied</dt>
                <dd>{fmtDate(app.applied_on)}</dd>
                <dt>Location</dt>
                <dd>{app.location ?? '—'}</dd>
                <dt>Posting</dt>
                <dd>
                  {app.posting_url ? (
                    <a href={app.posting_url} target="_blank" rel="noreferrer noopener">
                      {app.posting_url}
                    </a>
                  ) : (
                    '—'
                  )}
                </dd>
                <dt>Notes</dt>
                <dd className="pre">{app.notes ?? '—'}</dd>
              </dl>
            </Card>
          )}

          <Card title="Status">
            {readOnly ? null : app.allowed_transitions.length > 0 ? (
              <div className="row wrap" role="group" aria-label="Move to">
                <span className="muted small">Move to:</span>
                {app.allowed_transitions.map((s) => (
                  <button key={s} className="secondary small" onClick={() => setStatus.mutate({ to_status: s })}>
                    {STATUS_LABEL[s]}
                  </button>
                ))}
              </div>
            ) : (
              <p className="muted small">{STATUS_LABEL[app.current_status]} is a final status.</p>
            )}
            {!readOnly && (
              <details className="override">
                <summary>Override (correct a mistake)</summary>
                <form className="row" onSubmit={submitOverride}>
                  <label>
                    Force status
                    <select name="to_status" defaultValue="">
                      <option value="" disabled>
                        Choose…
                      </option>
                      {STATUSES.filter((s) => s !== app.current_status).map((s) => (
                        <option key={s} value={s}>
                          {STATUS_LABEL[s]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button type="submit" className="secondary small">
                    Apply override
                  </button>
                </form>
              </details>
            )}
            <ErrorText error={setStatus.error} />

            <h3>History</h3>
            <ol className="timeline" aria-label="Status history">
              {[...app.status_events].reverse().map((e) => (
                <li key={e.id} style={{ '--dot': `var(--${e.to_status})` } as CSSProperties}>
                  <div>
                    {e.from_status ? (
                      <>
                        {STATUS_LABEL[e.from_status]} → <strong>{STATUS_LABEL[e.to_status]}</strong>
                      </>
                    ) : (
                      <>
                        Created as <strong>{STATUS_LABEL[e.to_status]}</strong>
                      </>
                    )}
                  </div>
                  <div className="muted small">
                    {fmtDateTime(e.occurred_at)} · {e.source === 'email' ? 'from an email' : 'manual'}
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        </div>

        <Card title="Deadlines and interviews" icon={<CalendarBlankIcon />}>
          {app.events.length === 0 ? (
            <p className="muted small">None yet.</p>
          ) : (
            <ul className="list">
              {app.events.map((e) => (
                <li key={e.id}>
                  <EventTag kind={e.kind} />
                  <div className="grow">
                    <div>{fmtDateTime(e.at)}</div>
                    {e.notes && <div className="muted small">{e.notes}</div>}
                  </div>
                  {!readOnly && (
                    <button
                      className="link small"
                      onClick={() => removeEvent.mutate(e.id)}
                      aria-label={`Remove ${e.kind} on ${fmtDateTime(e.at)}`}
                    >
                      Remove
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {!readOnly && (
            <form className="stack small-gap" onSubmit={submitEvent}>
              <h3>Add a date</h3>
              <div className="row wrap">
                <label>
                  Type
                  <select name="kind" defaultValue="interview">
                    <option value="interview">Interview</option>
                    <option value="deadline">Deadline</option>
                  </select>
                </label>
                <label>
                  When
                  <input name="at" type="datetime-local" required />
                </label>
              </div>
              <label>
                Details
                <input name="notes" maxLength={2000} placeholder="e.g. Panel with 3 engineers" />
              </label>
              <ErrorText error={addEvent.error ?? removeEvent.error} />
              <button type="submit" className="secondary" disabled={addEvent.isPending}>
                Add date
              </button>
            </form>
          )}
        </Card>
      </div>
    </div>
  )
}
