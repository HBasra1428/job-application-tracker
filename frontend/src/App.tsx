import { useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { NavLink, Navigate, Route, Routes } from 'react-router-dom'
import { api, useMe, type User, formValues } from './api'
import ApplicationDetailPage from './pages/ApplicationDetail'
import ApplicationsPage from './pages/Applications'
import DashboardPage from './pages/Dashboard'
import InboxPage from './pages/Inbox'
import { ErrorText } from './ui'

export default function App() {
  const me = useMe()
  const qc = useQueryClient()

  if (me.isPending) return <p className="loading">Loading…</p>
  if (!me.data) return <Login />

  async function logout() {
    await api('/auth/logout', 'POST')
    qc.setQueryData(['me'], null) // shows the login screen
    qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' }) // drop the last user's cached data
  }

  return (
    <>
      <header className="topbar">
        <nav aria-label="Main">
          <strong className="brand">Job tracker</strong>
          <NavLink to="/" end>
            Dashboard
          </NavLink>
          <NavLink to="/applications">Applications</NavLink>
          <NavLink to="/inbox">Inbox</NavLink>
        </nav>
        <div className="topbar-user">
          <span>{me.data.email}</span>
          <button className="link" onClick={logout}>
            Log out
          </button>
        </div>
      </header>
      {me.data.is_demo && (
        <p className="demo-banner">
          You're viewing a read-only demo with sample data. Log out and sign up to track your own applications.
        </p>
      )}
      <main>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/applications" element={<ApplicationsPage />} />
          <Route path="/applications/:id" element={<ApplicationDetailPage />} />
          <Route path="/inbox" element={<InboxPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </>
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
      <h1>Job application tracker</h1>
      <p className="muted">Every application, its status history and its deadlines in one place.</p>
      <form className="card stack" onSubmit={submit}>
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
    </main>
  )
}
