import { useQuery } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  api,
  fmtDate,
  STATUS_LABEL,
  STATUSES,
  useApiMutation,
  useMe,
  type Application,
  type ApplicationDetail,
  formValues,
} from '../api'
import { Card, ErrorText, StatusBadge } from '../ui'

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
    <div className="stack">
      <div className="page-header">
        <h1>Applications</h1>
        {!readOnly && <button onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : 'Add application'}</button>}
      </div>

      {adding && <AddApplication />}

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
          <input type="date" value={params.get('applied_from') ?? ''} onChange={(e) => setFilter('applied_from', e.target.value)} />
        </label>
        <label>
          Applied to
          <input type="date" value={params.get('applied_to') ?? ''} onChange={(e) => setFilter('applied_to', e.target.value)} />
        </label>
      </div>

      <ErrorText error={error} />
      {data && data.length === 0 && <p className="muted">No applications match.</p>}
      {data && data.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Company</th>
                <th>Role</th>
                <th>Status</th>
                <th>Applied</th>
                <th>Location</th>
              </tr>
            </thead>
            <tbody>
              {data.map((a) => (
                <tr key={a.id}>
                  <td>
                    <Link to={`/applications/${a.id}`}>{a.company}</Link>
                  </td>
                  <td>{a.role}</td>
                  <td>
                    <StatusBadge status={a.current_status} />
                    {a.likely_ghosted && <span className="flag" title="No reply in 21+ days">No reply 21d+</span>}
                  </td>
                  <td>{fmtDate(a.applied_on)}</td>
                  <td>{a.location ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function AddApplication() {
  const navigate = useNavigate()
  const create = useApiMutation((body: Record<string, string>) => api<ApplicationDetail>('/applications', 'POST', body))

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    create.mutate(formValues(e.currentTarget), { onSuccess: (app) => navigate(`/applications/${app.id}`) })
  }

  return (
    <Card title="New application">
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
    </Card>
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
      <label className="span-2">
        Notes
        <textarea name="notes" rows={3} defaultValue={app?.notes ?? ''} />
      </label>
    </>
  )
}
