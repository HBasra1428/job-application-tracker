import { defineConfig, devices } from '@playwright/test'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Dedicated ports and a fresh SQLite file per run, so e2e never touches the dev servers or dev data.
const API_PORT = 8100
const WEB_PORT = 5180
const db = join(tmpdir(), `jobtracker-e2e-${Date.now()}.db`).replaceAll('\\', '/')
const backend = 'uv run --directory ../backend'

export default defineConfig({
  testDir: './e2e',
  workers: 1, // one SQLite file; serial runs keep it deterministic
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: `http://localhost:${WEB_PORT}`, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: `${backend} alembic upgrade head && ${backend} python -m jobtracker.seed && ${backend} uvicorn jobtracker.main:app --port ${API_PORT}`,
      url: `http://127.0.0.1:${API_PORT}/api/health`,
      env: { DATABASE_URL: `sqlite:///${db}` },
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: `npx vite --port ${WEB_PORT} --strictPort --bypass-lock`,
      url: `http://localhost:${WEB_PORT}`,
      env: { API_URL: `http://127.0.0.1:${API_PORT}` },
      reuseExistingServer: false,
    },
  ],
})
