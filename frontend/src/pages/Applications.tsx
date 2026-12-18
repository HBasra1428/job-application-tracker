import { useQuery } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  api,
  daysSince,
  fmtDate,
  STATUS_LABEL,
  STATUSES,
  useApiMutation,
  useMe,
  type Application,
  type ApplicationDetail,
  formValues,
} from '../api'
import { ErrorText, NoReplyFlag, Pen, StatusLabel } from '../ui'

const FILTERS = ['q', 'status', 'applied_from', 'applied_to'] as const

export default function ApplicationsPage() {
  const [params, setParams] = useSearchParams()
  const [adding, setAdding] = useState(false)
  const readOnly = useMe().data?.is_demo
  const query = params.toString()
  const { data, error } = useQuery({
    queryKey: ['applications', query],
    queryFn: () => api<Application[]>(`/applications?${query}`),
  })

  function setFilter(key: (typeof FILTERS)[number], value: string) {
    // Read the live URL: two quick edits must not overwrite each other with a stale render's params.
    const next = new URLSearchParams(window.location.search)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  return (
    <div className="page">
      <header className="band page-head">
        <h1>
          Applications
          {data && <span className="count">{data.length} shown</span>}
        </h1>
        {!readOnly && (
          <button className={adding ? 'quiet' : undefined} onClick={() => setAdding(!adding)}>
            {adding ? 'Cancel' : 'Add application'}
          </button>
        )}
      </header>

      {adding && <AddApplication />}

      <div className="section">
        <div className="filters" role="search">
          <label>
            Search
            <input
              type="search"
              placeholder="Company or role"
              defaultValue={params.get('q') ?? ''}
              onChange={(e) => setFilter('q', e.target.value)}
            />
          </label>
          <label>
            Status
            <select value={params.get('status') ?? ''} onChange={(e) => setFilter('status', e.target.value)}>
              <option value="">All statuses</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Applied from
            <input
              type="date"
              value={params.get('applied_from') ?? ''}
              onChange={(e) => setFilter('applied_from', e.target.value)}
            />
          </label>
          <label>
            Applied to
            <input
              type="date"
              value={params.get('applied_to') ?? ''}
              onChange={(e) => setFilter('applied_to', e.target.value)}
            />
          </label>
        </div>

        <ErrorText error={error} />
        {data && data.length === 0 && (
          <p className="soft">
            {query
              ? 'No applications match. Try a shorter search or clear the filters.'
              : "No applications yet. Add the first one you're working on."}
          </p>
        )}
        {data && data.length > 0 && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th className="nowrap col-date">Applied</th>
                  <th className="col-location">Location</th>
                  <th className="nowrap col-date">Last change</th>
                </tr>
              </thead>
              <tbody>
                {data.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <Link to={`/applications/${a.id}`} className="who">
                        {a.current_status === 'rejected' || a.current_status === 'ghosted' ? (
                          <Pen kind="strike">{a.company}</Pen>
                        ) : (
                          a.company
                        )}
                      </Link>
                    </td>
                    <td>{a.role}</td>
                    <td className="nowrap">
                      <StatusLabel status={a.current_status} />
                    </td>
                    <td className="nowrap col-date">{fmtDate(a.applied_on)}</td>
                    <td className="col-location">{a.location ?? '—'}</td>
                    <td className="nowrap soft col-date">
                      {a.likely_ghosted ? (
                        <NoReplyFlag days={daysSince(a.last_status_change)} />
                      ) : (
                        ago(a.last_status_change)
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

function ago(value: string | null) {
  const days = daysSince(value)
  return days === null ? '—' : days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`
}

function AddApplication() {
  const navigate = useNavigate()
  const create = useApiMutation((body: Record<string, string>) => api<ApplicationDetail>('/applications', 'POST', body))

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    create.mutate(formValues(e.currentTarget), { onSuccess: (app) => navigate(`/applications/${app.id}`) })
  }

  return (
    <section className="panel section">
      <h2>New application</h2>
      <form className="form-grid" onSubmit={submit}>
        <ApplicationFields />
        <label>
          Status
          <select name="status" defaultValue="applied">
            <option value="saved">Saved (not applied yet)</option>
            <option value="applied">Applied</option>
          </select>
        </label>
        <div className="form-actions">
          <ErrorText error={create.error} />
          <button type="submit" disabled={create.isPending}>
            Save application
          </button>
        </div>
      </form>
    </section>
  )
}

/** Shared by the add form and the edit form on the detail page. */
export function ApplicationFields({ app }: { app?: Application }) {
  const [today] = useState(() => new Date().toLocaleDateString('en-CA')) // YYYY-MM-DD in local time
  return (
    <>
      <label>
        Company
        <input name="company" required maxLength={200} defaultValue={app?.company} />
      </label>
      <label>
        Role
        <input name="role" required maxLength={200} defaultValue={app?.role} />
      </label>
      <label>
        Posting URL
        <input name="posting_url" type="url" defaultValue={app?.posting_url ?? ''} />
      </label>
      <label>
        Location
        <input name="location" maxLength={200} defaultValue={app?.location ?? ''} />
      </label>
      <label>
        Date applied
        <input name="applied_on" type="date" defaultValue={app ? (app.applied_on ?? '') : today} />
      </label>
      <label className="wide">
        Notes
        <textarea name="notes" rows={3} defaultValue={app?.notes ?? ''} />
      </label>
    </>
  )
}
