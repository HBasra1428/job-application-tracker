import { MagnifyingGlassIcon, PlusIcon } from '@phosphor-icons/react'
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
import { Card, ErrorText, NoReplyFlag, StatusLabel } from '../ui'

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
        <div className="title-row">
          <h1>Applications</h1>
          {data && <span className="muted num">{data.length} shown</span>}
        </div>
        {!readOnly && (
          <button onClick={() => setAdding(!adding)}>
            {adding ? (
              'Cancel'
            ) : (
              <>
                <PlusIcon weight="bold" /> Add application
              </>
            )}
          </button>
        )}
      </div>

      {adding && <AddApplication />}

      <div className="toolbar" role="search">
        <label>
          Search
          <span className="input-icon">
            <MagnifyingGlassIcon />
            <input
              type="search"
              placeholder="Company or role"
              defaultValue={params.get('q') ?? ''}
              onChange={(e) => setFilter('q', e.target.value)}
            />
          </span>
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
        <p className="muted">{query ? 'No applications match.' : 'No applications yet. Add one to get started.'}</p>
      )}
      {data && data.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Company</th>
                <th>Role</th>
                <th>Status</th>
                <th>Applied</th>
                <th className="col-location">Location</th>
                <th className="num">Last update</th>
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
                    <StatusLabel status={a.current_status} />
                  </td>
                  <td className="num">{fmtDate(a.applied_on)}</td>
                  <td className="col-location">{a.location ?? '—'}</td>
                  <td className="num muted">
                    {a.likely_ghosted ? (
                      <NoReplyFlag label={ago(a.last_status_change)} />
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
  )
}

function ago(value: string | null) {
  const days = daysSince(value)
  return days === null ? '—' : days === 0 ? 'today' : `${days}d ago`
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
