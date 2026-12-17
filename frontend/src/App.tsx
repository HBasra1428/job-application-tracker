import { BriefcaseIcon, CircleHalfIcon, InfoIcon, SignOutIcon, SquaresFourIcon, TrayIcon } from '@phosphor-icons/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { NavLink, Navigate, Route, Routes } from 'react-router-dom'
import { api, useMe, type Email, type User, formValues } from './api'
import ApplicationDetailPage from './pages/ApplicationDetail'
import ApplicationsPage from './pages/Applications'
import DashboardPage from './pages/Dashboard'
import InboxPage from './pages/Inbox'
import { ErrorText } from './ui'

export default function App() {
  const me = useMe()
  const qc = useQueryClient()
  const pending = useQuery({
    queryKey: ['emails', 'pending'],
    queryFn: () => api<Email[]>('/emails?review_state=pending'),
    enabled: !!me.data,
  })

  if (me.isPending) return <p className="loading">Loading…</p>
  if (!me.data) return <Login />

  async function logout() {
    await api('/auth/logout', 'POST')
    qc.setQueryData(['me'], null) // shows the login screen
    qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' }) // drop the last user's cached data
  }

  const toReview = pending.data?.length ?? 0

  return (
    <div className="shell">
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <aside className="sidebar">
        <Brand />
        <nav className="nav" aria-label="Main">
          <NavLink to="/" end>
            <SquaresFourIcon size={20} /> Dashboard
          </NavLink>
          <NavLink to="/applications">
            <BriefcaseIcon size={20} /> Applications
          </NavLink>
          <NavLink to="/inbox">
            <TrayIcon size={20} /> Inbox
            {toReview > 0 && (
              <span className="count">
                {toReview}
                <span className="sr-only"> to review</span>
              </span>
            )}
          </NavLink>
        </nav>
        <div className="sidebar-footer">
          <ThemeSelect />
          <span className="user-email">{me.data.email}</span>
          <button className="secondary small" onClick={logout}>
            <SignOutIcon /> Log out
          </button>
        </div>
      </aside>
      <div className="content">
        {me.data.is_demo && (
          <p className="demo-banner">
            <InfoIcon />
            You're viewing a read-only demo with sample data. Log out and sign up to track your own applications.
          </p>
        )}
        <main id="main" tabIndex={-1}>
          <Routes>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/applications" element={<ApplicationsPage />} />
            <Route path="/applications/:id" element={<ApplicationDetailPage />} />
            <Route path="/inbox" element={<InboxPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
    </div>
  )
}

function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark">
        <BriefcaseIcon size={18} weight="bold" />
      </span>
      Job tracker
    </div>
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
      <span className="row theme-label">
        <CircleHalfIcon /> Theme
      </span>
      <select value={theme} onChange={(e) => change(e.target.value)}>
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  )
}

function Login() {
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
    <main className="login">
      <div className="login-inner">
        <Brand />
        <p className="muted">Every application, its status history and its deadlines in one place.</p>
        <form className="card stack" onSubmit={submit}>
          <h1>{mode === 'login' ? 'Log in' : 'Create an account'}</h1>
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
          <button type="submit" disabled={busy}>
            {mode === 'login' ? 'Log in' : 'Sign up'}
          </button>
          <button type="button" className="link" onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}>
            {mode === 'login' ? 'No account? Sign up' : 'Have an account? Log in'}
          </button>
        </form>
        <button className="secondary" disabled={busy} onClick={() => run(() => api<User>('/auth/demo', 'POST'))}>
          Try the demo
        </button>
      </div>
    </main>
  )
}
