import { expect, test, type Page } from '@playwright/test'

async function signUp(page: Page) {
  const email = `e2e-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`
  await page.goto('/')
  await page.getByRole('button', { name: 'No account? Sign up' }).click()
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill('correct-horse-battery')
  await page.getByRole('button', { name: 'Sign up' }).click()
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible()
  return email
}

async function addApplication(page: Page, company: string, role: string) {
  await page.getByRole('link', { name: 'Applications', exact: true }).click()
  await page.getByRole('button', { name: 'Add application' }).click()
  await page.getByLabel('Company').fill(company)
  await page.getByLabel('Role').fill(role)
  await page.getByLabel('Location').fill('Calgary, AB')
  await page.getByRole('button', { name: 'Save application' }).click()
  await expect(page.getByRole('heading', { name: company })).toBeVisible()
}

async function pasteEmail(page: Page, sender: string, subject: string, body: string) {
  await page.getByRole('link', { name: 'Inbox' }).click()
  await page.getByLabel('From').fill(sender)
  await page.getByLabel('Subject').fill(subject)
  await page.getByLabel('Body').fill(body)
  await page.getByRole('button', { name: 'Process email' }).click()
}

test('sign up, log out and log back in', async ({ page }) => {
  const email = await signUp(page)
  await page.getByRole('button', { name: 'Log out' }).click()
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill('wrong-password')
  await page.getByRole('button', { name: 'Log in' }).click()
  await expect(page.getByRole('alert')).toHaveText('Wrong email or password')
  await page.getByLabel('Password').fill('correct-horse-battery')
  await page.getByRole('button', { name: 'Log in' }).click()
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible()
})

test('status pipeline: allowed moves, history timeline and override', async ({ page }) => {
  await signUp(page)
  await addApplication(page, 'Shopify', 'Backend Intern')
  const moveTo = page.getByRole('group', { name: 'Move to' })
  // From Applied you can't go back to Saved.
  await expect(moveTo.getByRole('button', { name: 'Saved' })).toHaveCount(0)
  await moveTo.getByRole('button', { name: 'Interview' }).click()
  await expect(page.getByText('Interview', { exact: true }).first()).toBeVisible()
  await moveTo.getByRole('button', { name: 'Offer' }).click()
  await expect(page.getByText('Offer is a final status.')).toBeVisible()

  const history = page.getByRole('list', { name: 'Status history' }).getByRole('listitem')
  await expect(history).toHaveText([/Interview → Offer/, /Applied → Interview/, /Created as Applied/])

  page.once('dialog', (d) => d.accept())
  await page.getByText('Override (correct a mistake)').click()
  await page.getByLabel('Force status').selectOption('applied')
  await page.getByRole('button', { name: 'Apply override' }).click()
  await expect(history.first()).toHaveText(/Offer → Applied/)
})

test('edit, add an interview date and see it on the dashboard, then delete', async ({ page }) => {
  await signUp(page)
  await addApplication(page, 'RBC', 'Developer Co-op')
  await page.getByRole('button', { name: 'Edit' }).click()
  await page.getByLabel('Notes').fill('Referred by Sam')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Referred by Sam')).toBeVisible()

  const inTwoDays = new Date(Date.now() + 2 * 86_400_000)
  const local = new Date(inTwoDays.getTime() - inTwoDays.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
  await page.getByLabel('When').fill(local)
  await page.getByLabel('Details').fill('Panel round')
  await page.getByRole('button', { name: 'Add date' }).click()
  await expect(page.getByText('Panel round')).toBeVisible()

  await page.getByRole('link', { name: 'Today' }).click()
  await expect(page.getByRole('link', { name: 'RBC, Developer Co-op' })).toBeVisible()
  await expect(page.getByText(/Panel round/)).toBeVisible()

  await page.getByRole('link', { name: 'RBC, Developer Co-op' }).click()
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByText('No applications yet.')).toBeVisible()
})

test('search and filter the list', async ({ page }) => {
  await signUp(page)
  await addApplication(page, 'Stripe', 'Platform Intern')
  await page.getByRole('group', { name: 'Move to' }).getByRole('button', { name: 'Rejected' }).click()
  await addApplication(page, 'Wealthsimple', 'Full Stack Co-op')
  await page.getByRole('link', { name: 'Applications', exact: true }).click()

  const rows = page.locator('tbody tr')
  await expect(rows).toHaveCount(2)
  await page.getByLabel('Search').fill('wealth')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Wealthsimple')
  await page.getByLabel('Search').fill('')
  await page.getByLabel('Status').selectOption('rejected')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Stripe')

  // Dashboard status tiles link to the filtered list.
  await page.getByRole('link', { name: 'Today' }).click()
  await page.getByRole('link', { name: 'Rejected 1' }).click()
  await expect(page).toHaveURL(/status=rejected/)
  await expect(rows).toHaveCount(1)
})

test('confident emails update data; unsure ones wait in the review queue', async ({ page }) => {
  await signUp(page)

  // A clear confirmation from an ATS creates the application by itself.
  const confirmation = [
    'Stripe Recruiting <no-reply@us.greenhouse-mail.io>',
    'Thanks for your application to Stripe',
    'We have received your application for the Software Engineering Intern position.',
  ] as const
  await pasteEmail(page, ...confirmation)
  await expect(page.getByText('Applied automatically').first()).toBeVisible()
  await expect(page.getByRole('link', { name: 'Stripe, Software Engineering Intern' }).first()).toBeVisible()

  // Pasting the same email again changes nothing.
  await pasteEmail(page, ...confirmation)
  await expect(page.getByText(/Already processed this email/)).toBeVisible()

  // A vague recruiter email is held for review instead of changing anything.
  await pasteEmail(page, 'Jane <jane.recruits@gmail.com>', 'Quick chat?', 'I saw your application to Stripe and would love to chat with you.')
  await expect(page.getByText('Needs review', { exact: true })).toBeVisible()
  const item = page.getByRole('article', { name: 'Review: Quick chat?' })
  await expect(item).toBeVisible()
  await expect(item.getByLabel('Type')).toHaveValue('interview')
  await item.getByRole('button', { name: 'Confirm' }).click()
  await expect(page.getByText('Nothing to review.')).toBeVisible()

  await page.getByRole('link', { name: 'Stripe, Software Engineering Intern' }).first().click()
  const history = page.getByRole('list', { name: 'Status history' }).getByRole('listitem')
  await expect(history).toHaveText([/Applied → Interview.*from an email/, /Created as Applied.*from an email/])
})

test('demo account is read-only', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Try the demo' }).click()
  await expect(page.getByText(/read-only demo/)).toBeVisible()
  await expect(page.getByTestId('response-rate')).toHaveText(/\d+%/)
  // The brief is written from the seed data: next interview, emails to review, the quietest application.
  await expect(page.getByTestId('brief')).toHaveText(
    /^Interview with RBC .*Two emails to look at, and Wealthsimple has gone quiet for \d+ days\.$/,
  )
  await page.getByRole('link', { name: 'Applications', exact: true }).click()
  await expect(page.locator('tbody tr')).toHaveCount(12)
  await expect(page.getByRole('button', { name: 'Add application' })).toHaveCount(0)
  await page.getByRole('link', { name: 'Inbox' }).click()
  await expect(page.getByRole('article')).toHaveCount(2)
  await expect(page.getByRole('button', { name: 'Confirm' }).first()).toBeDisabled()
})

test('theme choice survives a reload; inbox shows how many emails need review', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Try the demo' }).click()
  await expect(page.getByRole('link', { name: 'Inbox 2 to review' })).toBeVisible()
  await page.getByLabel('Theme').selectOption('dark')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.getByLabel('Theme')).toHaveValue('dark')
})
