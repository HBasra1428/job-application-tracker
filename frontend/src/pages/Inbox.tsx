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
import { ErrorText, Section } from '../ui'

const STATE_LABEL: Record<Email['review_state'], string> = {
  pending: 'Needs review',
  auto_applied: 'Applied automatically',
  confirmed: 'Confirmed by you',
  dismissed: 'Dismissed',
  ignored: 'Ignored (not job-related)',
}

const GUESS: Record<EmailType, string> = {
  confirmation: 'an application confirmation',
  assessment: 'an assessment or online test',
  interview: 'an interview invite',
  rejection: 'a rejection',
  offer: 'an offer',
  not_job: 'something unrelated to a job',
}

export default function InboxPage() {
  const readOnly = useMe().data?.is_demo
  const emails = useQuery({ queryKey: ['emails'], queryFn: () => api<Email[]>('/emails') })
  const apps = useQuery({ queryKey: ['applications', ''], queryFn: () => api<Application[]>('/applications') })
  const pending = emails.data?.filter((e) => e.review_state === 'pending') ?? []
  const handled = emails.data?.filter((e) => e.review_state !== 'pending') ?? []
  const appName = (id: number | null) => {
    const app = apps.data?.find((a) => a.id === id)
    return app ? `${app.company}, ${app.role}` : null
  }

  return (
    <div className="page">
      <header className="band section">
        <h1>Inbox</h1>
        <p className="soft intro">
          Paste a confirmation, interview or rejection email. When the match is clear, the application updates on its
          own; anything less certain waits here for you to check.
        </p>
      </header>

      <div className={readOnly ? 'reading' : 'inbox'}>
        {!readOnly && <PasteEmail appName={appName} />}

        <Section title={`Waiting for you (${pending.length})`}>
          <ErrorText error={emails.error} />
          {pending.length === 0 ? (
            <p className="soft">Nothing to review.</p>
          ) : (
            <div className="letters">
              {pending.map((e) => (
                <ReviewItem key={e.id} email={e} apps={apps.data ?? []} readOnly={!!readOnly} appName={appName} />
              ))}
            </div>
          )}
        </Section>
      </div>

      {handled.length > 0 && (
        <Section title="Already handled">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th className="nowrap">Received</th>
                  <th>Subject</th>
                  <th>Type</th>
                  <th>Result</th>
                </tr>
              </thead>
              <tbody>
                {handled.map((e) => (
                  <tr key={e.id}>
                    <td className="nowrap">{fmtDate(e.received_at)}</td>
                    <td>{e.subject || '(no subject)'}</td>
                    <td>{EMAIL_TYPE_LABEL[e.parsed_type]}</td>
                    <td>
                      {STATE_LABEL[e.review_state]}
                      {e.matched_application_id && appName(e.matched_application_id) && (
                        <>
                          {': '}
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
        </Section>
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
    <section className="panel section">
      <h2>Paste an email</h2>
      <form className="section" onSubmit={submit}>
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
          <textarea name="body" rows={8} required />
        </label>
        <ErrorText error={ingest.error} />
        <div className="form-actions">
          <button type="submit" disabled={ingest.isPending}>
            Process email
          </button>
        </div>
      </form>
      <div aria-live="polite">
        {result && (
          <p className={`result result-${result.review_state}`}>
            {result.duplicate && 'Already processed this email. '}
            <strong>{STATE_LABEL[result.review_state]}</strong>
            {`: ${GUESS[result.parsed_type]}`}
            {`, ${Math.round(result.confidence * 100)}% sure`}
            {result.review_state === 'auto_applied' && appName(result.matched_application_id) && (
              <>
                {', for '}
                <Link to={`/applications/${result.matched_application_id}`}>
                  {appName(result.matched_application_id)}
                </Link>
              </>
            )}
            .
          </p>
        )}
      </div>
    </section>
  )
}

function ReviewItem({
  email,
  apps,
  readOnly,
  appName,
}: {
  email: Email
  apps: Application[]
  readOnly: boolean
  appName: (id: number | null) => string | null
}) {
  const [type, setType] = useState<EmailType>(email.parsed_type)
  const [target, setTarget] = useState(email.matched_application_id ? String(email.matched_application_id) : 'new')
  const confirm = useApiMutation((body: object) => api(`/emails/${email.id}/confirm`, 'POST', body))
  const dismiss = useApiMutation(() => api(`/emails/${email.id}/dismiss`, 'POST'))
  const blocked = confirm.error && 'status' in confirm.error && confirm.error.status === 409
  const about = appName(email.matched_application_id) ?? email.suggestion.company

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
    <article className="letter" aria-label={`Review: ${email.subject || email.sender}`}>
      <div>
        <h3>{email.subject || '(no subject)'}</h3>
        <p className="soft small">
          {email.sender}, {fmtDate(email.received_at)}
        </p>
      </div>
      <p className="guess">
        Looks like {GUESS[email.parsed_type]}
        {about && email.parsed_type !== 'not_job' && ` from ${about}`}, {Math.round(email.confidence * 100)}% sure.
      </p>
      <details>
        <summary>Show the email</summary>
        <p className="pre email-text">{email.body}</p>
      </details>
      <form onSubmit={submit}>
        <fieldset disabled={readOnly} className="resolve">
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
                    {a.company}, {a.role}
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
            <label className="check">
              <input type="checkbox" name="override" /> Override the pipeline rules
            </label>
          )}
          <div className="actions">
            <button type="submit">Confirm</button>
            <button type="button" className="quiet" onClick={() => dismiss.mutate()}>
              Dismiss
            </button>
          </div>
        </fieldset>
      </form>
      <ErrorText error={confirm.error ?? dismiss.error} />
    </article>
  )
}
