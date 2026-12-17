import { CheckCircleIcon, EnvelopeIcon, InfoIcon, TrayIcon, WarningIcon } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  api,
  EMAIL_TYPE_LABEL,
  EMAIL_TYPES,
  fmtDate,
  useApiMutation,
  useMe,
  type Application,
  type Email,
  type EmailType,
  formValues,
} from '../api'
import { Card, ErrorText } from '../ui'

const STATE_LABEL: Record<Email['review_state'], string> = {
  pending: 'Needs review',
  auto_applied: 'Applied automatically',
  confirmed: 'Confirmed by you',
  dismissed: 'Dismissed',
  ignored: 'Ignored (not job-related)',
}

export default function InboxPage() {
  const readOnly = useMe().data?.is_demo
  const emails = useQuery({ queryKey: ['emails'], queryFn: () => api<Email[]>('/emails') })
  const apps = useQuery({ queryKey: ['applications', ''], queryFn: () => api<Application[]>('/applications') })
  const pending = emails.data?.filter((e) => e.review_state === 'pending') ?? []
  const handled = emails.data?.filter((e) => e.review_state !== 'pending') ?? []
  const appName = (id: number | null) => {
    const app = apps.data?.find((a) => a.id === id)
    return app ? `${app.company} — ${app.role}` : null
  }

  return (
    <div className="stack">
      <h1>Inbox</h1>
      <p className="muted intro">
        Paste a confirmation, interview or rejection email. Confident matches update your applications; anything the
        parser isn't sure about waits here for you.
      </p>
      <div className="grid-2">
        {!readOnly && <PasteEmail appName={appName} />}

        <Card title={`Review queue (${pending.length})`} icon={<TrayIcon />}>
          <ErrorText error={emails.error} />
          {pending.length === 0 ? (
            <p className="muted">Nothing to review.</p>
          ) : (
            <div className="stack">
              {pending.map((e) => (
                <ReviewItem key={e.id} email={e} apps={apps.data ?? []} readOnly={!!readOnly} />
              ))}
            </div>
          )}
        </Card>
      </div>

      {handled.length > 0 && (
        <Card title="Processed" icon={<CheckCircleIcon />} className="flush">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Received</th>
                  <th>Subject</th>
                  <th>Type</th>
                  <th>Result</th>
                </tr>
              </thead>
              <tbody>
                {handled.map((e) => (
                  <tr key={e.id}>
                    <td className="num">{fmtDate(e.received_at)}</td>
                    <td className="wrap-cell">{e.subject || '(no subject)'}</td>
                    <td>{EMAIL_TYPE_LABEL[e.parsed_type]}</td>
                    <td>
                      {STATE_LABEL[e.review_state]}
                      {e.matched_application_id && appName(e.matched_application_id) && (
                        <>
                          {' · '}
                          <Link to={`/applications/${e.matched_application_id}`}>
                            {appName(e.matched_application_id)}
                          </Link>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  )
}

function PasteEmail({ appName }: { appName: (id: number | null) => string | null }) {
  const ingest = useApiMutation((body: Record<string, string>) => api<Email>('/emails', 'POST', body))
  const result = ingest.data

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    ingest.mutate({ subject: '', body: '', ...formValues(form) }, { onSuccess: () => form.reset() })
  }

  return (
    <Card title="Add an email" icon={<EnvelopeIcon />}>
      <form className="stack" onSubmit={submit}>
        <label>
          From
          <input name="sender" required placeholder="Stripe Recruiting <no-reply@greenhouse.io>" />
        </label>
        <label>
          Subject
          <input name="subject" />
        </label>
        <label>
          Body
          <textarea name="body" rows={6} required />
        </label>
        <ErrorText error={ingest.error} />
        <button type="submit" disabled={ingest.isPending}>
          Process email
        </button>
      </form>
      <div aria-live="polite">
        {result && (
          <p className={`result result-${result.review_state}`}>
            {result.review_state === 'pending' ? <WarningIcon size={18} /> : <InfoIcon size={18} />}
            <span>
              {result.duplicate && 'Already processed this email. '}
              <strong>{STATE_LABEL[result.review_state]}</strong>
              {result.parsed_type !== 'not_job' && ` · ${EMAIL_TYPE_LABEL[result.parsed_type]}`}
              {` · confidence ${Math.round(result.confidence * 100)}%`}
              {result.review_state === 'auto_applied' && appName(result.matched_application_id) && (
                <>
                  {' · '}
                  <Link to={`/applications/${result.matched_application_id}`}>
                    {appName(result.matched_application_id)}
                  </Link>
                </>
              )}
            </span>
          </p>
        )}
      </div>
    </Card>
  )
}

function ReviewItem({ email, apps, readOnly }: { email: Email; apps: Application[]; readOnly: boolean }) {
  const [type, setType] = useState<EmailType>(email.parsed_type)
  const [target, setTarget] = useState(email.matched_application_id ? String(email.matched_application_id) : 'new')
  const confirm = useApiMutation((body: object) => api(`/emails/${email.id}/confirm`, 'POST', body))
  const dismiss = useApiMutation(() => api(`/emails/${email.id}/dismiss`, 'POST'))
  const blocked = confirm.error && 'status' in confirm.error && confirm.error.status === 409

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const values = formValues(e.currentTarget)
    confirm.mutate({
      parsed_type: type,
      application_id: target === 'new' ? null : Number(target),
      company: values.company,
      role: values.role,
      override: values.override === 'on',
    })
  }

  return (
    <article className="review-item" aria-label={`Review: ${email.subject || email.sender}`}>
      <header>
        <strong>{email.subject || '(no subject)'}</strong>
        <span className="muted small">
          {email.sender} · {fmtDate(email.received_at)}
        </span>
      </header>
      <details>
        <summary>Show email</summary>
        <p className="pre email-body">{email.body}</p>
      </details>
      <p className="small">
        Parser guess: <strong>{EMAIL_TYPE_LABEL[email.parsed_type]}</strong>, confidence{' '}
        {Math.round(email.confidence * 100)}%
      </p>
      <form className="row wrap" onSubmit={submit}>
        <fieldset disabled={readOnly} className="row wrap">
          <label>
            Type
            <select value={type} onChange={(e) => setType(e.target.value as EmailType)}>
              {EMAIL_TYPES.map((t) => (
                <option key={t} value={t}>
                  {EMAIL_TYPE_LABEL[t]}
                </option>
              ))}
            </select>
          </label>
          {type !== 'not_job' && (
            <label>
              Application
              <select value={target} onChange={(e) => setTarget(e.target.value)}>
                <option value="new">New application…</option>
                {apps.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.company} — {a.role}
                  </option>
                ))}
              </select>
            </label>
          )}
          {type !== 'not_job' && target === 'new' && (
            <>
              <label>
                Company
                <input name="company" required defaultValue={email.suggestion.company ?? ''} />
              </label>
              <label>
                Role
                <input name="role" defaultValue={email.suggestion.role ?? ''} />
              </label>
            </>
          )}
          {blocked && (
            <label className="checkbox">
              <input type="checkbox" name="override" /> Override the pipeline rules
            </label>
          )}
          <button type="submit">Confirm</button>
          <button type="button" className="secondary" onClick={() => dismiss.mutate()}>
            Dismiss
          </button>
        </fieldset>
      </form>
      <ErrorText error={confirm.error ?? dismiss.error} />
    </article>
  )
}
