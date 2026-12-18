import { useQuery } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  api,
  daysSince,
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
import { ErrorText, NoReplyFlag, Section, StatusLabel } from '../ui'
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
    if (confirm(`Delete ${app!.company}, ${app!.role}, and its whole history? This can't be undone.`)) {
      remove.mutate(undefined, { onSuccess: () => navigate('/applications') })
    }
  }

  const since = app.status_events.at(-1)?.occurred_at

  return (
    <div className="page">
      <header className="band section">
        <Link to="/applications" className="back">
          All applications
        </Link>
        <div className="dossier-head">
          <div>
            <h1>{app.company}</h1>
            <p className="role">{app.role}</p>
          </div>
          {!readOnly && (
            <div className="moves">
              <button className="quiet" onClick={() => setEditing(!editing)}>
                {editing ? 'Cancel edit' : 'Edit'}
              </button>
              <button className="danger" onClick={deleteApp}>
                Delete
              </button>
            </div>
          )}
        </div>
        <div className="status-line">
          <StatusLabel key={app.current_status} status={app.current_status} />
          {since && <span className="soft">since {fmtDate(since)}</span>}
          {app.likely_ghosted && <NoReplyFlag days={daysSince(app.last_status_change)} />}
        </div>
        <ErrorText error={remove.error} />
      </header>

      {editing && (
        <section className="panel section">
          <h2>Edit details</h2>
          <form className="form-grid" onSubmit={saveEdit}>
            <ApplicationFields app={app} />
            <div className="form-actions">
              <ErrorText error={update.error} />
              <button type="submit" disabled={update.isPending}>
                Save changes
              </button>
            </div>
          </form>
        </section>
      )}

      <div className="dossier">
        <div className="page">
          {!readOnly && (
            <Section title="Status">
              {app.allowed_transitions.length > 0 ? (
                <div className="moves" role="group" aria-label="Move to">
                  <span className="soft small">Move to</span>
                  {STATUSES.filter((s) => app.allowed_transitions.includes(s)).map((s) => (
                    <button key={s} className="quiet small" onClick={() => setStatus.mutate({ to_status: s })}>
                      {STATUS_LABEL[s]}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="soft">{STATUS_LABEL[app.current_status]} is a final status.</p>
              )}
              {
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
                    <button type="submit" className="quiet">
                      Apply override
                    </button>
                  </form>
                </details>
              }
              <ErrorText error={setStatus.error} />
            </Section>
          )}

          <Section title="History">
            <ol className="log" aria-label="Status history">
              {[...app.status_events].reverse().map((e) => (
                <li key={e.id}>
                  <time dateTime={e.occurred_at}>{fmtDate(e.occurred_at)}</time>
                  <div>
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
                    <div className="how">
                      {new Date(e.occurred_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })},{' '}
                      {e.source === 'email' ? 'from an email' : 'by you'}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </Section>
        </div>

        <div className="page">
          {!editing && (
            <Section title="Details">
              <dl className="facts">
                <dt>Applied</dt>
                <dd>{fmtDate(app.applied_on)}</dd>
                <dt>Location</dt>
                <dd>{app.location ?? '—'}</dd>
                <dt>Posting</dt>
                <dd>
                  {app.posting_url ? (
                    <a href={app.posting_url} target="_blank" rel="noreferrer noopener">
                      {app.posting_url.replace(/^https?:\/\//, '')}
                    </a>
                  ) : (
                    '—'
                  )}
                </dd>
                <dt>Notes</dt>
                <dd className="pre">{app.notes ?? '—'}</dd>
              </dl>
            </Section>
          )}

          <Section title="Interviews and deadlines">
            {app.events.length === 0 ? (
              <p className="soft">Nothing scheduled.</p>
            ) : (
              <ul className="entries dates">
                {app.events.map((e) => (
                  <li key={e.id}>
                    <div>
                      <div className="when">{fmtDateTime(e.at)}</div>
                      <div className="soft small">
                        {e.kind === 'interview' ? 'Interview' : 'Deadline'}
                        {e.notes && `: ${e.notes}`}
                      </div>
                    </div>
                    {!readOnly && (
                      <button
                        className="text small"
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
              <form className="panel section" onSubmit={submitEvent}>
                <h2>Add a date</h2>
                <div className="form-grid">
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
                  <label className="wide">
                    Details
                    <input name="notes" maxLength={2000} placeholder="Panel with three engineers" />
                  </label>
                  <div className="form-actions">
                    <ErrorText error={addEvent.error ?? removeEvent.error} />
                    <button type="submit" className="quiet" disabled={addEvent.isPending}>
                      Add date
                    </button>
                  </div>
                </div>
              </form>
            )}
          </Section>
        </div>
      </div>
    </div>
  )
}
