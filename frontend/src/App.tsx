import { useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Link, NavLink, Navigate, Route, Routes } from 'react-router-dom'
import { api, useMe, usePendingEmails, type User, formValues } from './api'
import ApplicationDetailPage from './pages/ApplicationDetail'
import ApplicationsPage from './pages/Applications'
import InboxPage from './pages/Inbox'
import TodayPage from './pages/Today'
import { ErrorText, Pen } from './ui'

export default function App() {
  const me = useMe()
  const qc = useQueryClient()
  const pending = usePendingEmails(!!me.data)

  if (me.isPending) return <p className="loading">Loading…</p>
  if (!me.data) return <Welcome />

  async function logout() {
    await api('/auth/logout', 'POST')
    qc.setQueryData(['me'], null) // shows the welcome screen
    qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' }) // drop the last user's cached data
  }

  const toReview = pending.data?.length ?? 0

  return (
    <>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <header className="top">
        <div className="masthead">
          <Link to="/" className="wordmark">
            Job search notebook
          </Link>
          <nav className="tabs" aria-label="Main">
            <NavLink to="/" end>
              Today
            </NavLink>
            <NavLink to="/applications">Applications</NavLink>
            <NavLink to="/inbox">
              Inbox
              {toReview > 0 && ' '}
              {toReview > 0 && (
                <span className="tab-count">
                  {toReview}
                  <span className="sr-only"> to review</span>
                </span>
              )}
            </NavLink>
          </nav>
          <div className="account">
            <ThemeSelect />
            <span>{me.data.email}</span>
            <button className="text" onClick={logout}>
              Log out
            </button>
          </div>
        </div>
        {me.data.is_demo && (
          <p className="demo-note">
            You're looking at a read-only demo with sample data. Log out and sign up to keep your own notebook.
          </p>
        )}
      </header>
      <main id="main" tabIndex={-1}>
        <Routes>
          <Route path="/" element={<TodayPage />} />
          <Route path="/applications" element={<ApplicationsPage />} />
          <Route path="/applications/:id" element={<ApplicationDetailPage />} />
          <Route path="/inbox" element={<InboxPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </>
  )
}

function ThemeSelect() {
  const [theme, setTheme] = useState(document.documentElement.dataset.theme ?? 'system')

  function change(value: string) {
    setTheme(value)
    document.documentElement.dataset.theme = value
    localStorage.setItem('theme', value)
  }

  return (
    <label>
      <span className="sr-only">Theme</span>
      <select value={theme} onChange={(e) => change(e.target.value)}>
        <option value="system">System theme</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  )
}

function Welcome() {
  const qc = useQueryClient()
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)

  async function run(request: () => Promise<User>) {
    setBusy(true)
    setError(null)
    try {
      qc.setQueryData(['me'], await request())
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const body = formValues(e.currentTarget)
    run(() => api<User>(`/auth/${mode}`, 'POST', body))
  }

  return (
    <main className="welcome">
      <div className="welcome-story">
        <p className="wordmark">Job search notebook</p>
        <h1>Every application and every reply, in one notebook.</h1>
        <figure className="sample">
          <p>
            Interview with RBC on Friday.{' '}
            <Pen kind="circle" delay={400}>
              Two emails
            </Pen>{' '}
            to look at, and{' '}
            <Pen kind="underline" delay={900}>
              TD Bank
            </Pen>{' '}
            has gone quiet for 23 days.
          </p>
          <figcaption>Each morning it tells you what needs you, written out like this.</figcaption>
        </figure>
      </div>
      <div className="welcome-door">
        <div className="door-demo">
          <button className="big" disabled={busy} onClick={() => run(() => api<User>('/auth/demo', 'POST'))}>
            Try the demo
          </button>
          <p className="soft small">Opens a read-only notebook filled with sample applications.</p>
        </div>
        <p className="or">or</p>
        <form onSubmit={submit}>
          <h2>{mode === 'login' ? 'Log in' : 'Create an account'}</h2>
          <label>
            Email
            <input name="email" type="email" autoComplete="email" required />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              minLength={8}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              required
            />
          </label>
          <ErrorText error={error} />
          <div className="row">
            <button type="submit" className="quiet" disabled={busy}>
              {mode === 'login' ? 'Log in' : 'Sign up'}
            </button>
            <button type="button" className="text" onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}>
              {mode === 'login' ? 'No account? Sign up' : 'Have an account? Log in'}
            </button>
          </div>
        </form>
      </div>
    </main>
  )
}
