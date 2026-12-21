import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user hides the posts that are done, keeps the choice across a reload, and still sees them under Closed', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Forum hide done ${stamp}`
  const shipped = `Shipped post ${stamp}`
  const pending = `Pending post ${stamp}`
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('create-room').click()
  await screen.getByTestId('create-forum').click()
  await screen.getByTestId('create-name').fill(name)
  await screen.getByTestId('create-submit').click()
  await expect(screen.getByRole('heading', { level: 1, name })).toBeVisible({
    timeout: 30_000
  })

  for (const title of [shipped, pending]) {
    await screen.getByTestId('forum-new-post').click()
    await screen.getByTestId('forum-form-title').fill(title)
    await screen.getByTestId('forum-form-submit').click()
    await expect(
      screen.getByTestId('forum-post-open').filter({ hasText: title })
    ).toBeVisible({ timeout: 30_000 })
  }

  await screen
    .getByTestId('forum-post-open')
    .filter({ hasText: shipped })
    .click()
  await screen.getByTestId('forum-mark-done').click()
  await expect(screen.getByTestId('forum-post-status').first()).toHaveText(
    'Done',
    { timeout: 30_000 }
  )

  const row = (title: string) =>
    screen.getByTestId('forum-post-open').filter({ hasText: title })
  const toggle = screen.getByRole('button', { name: 'Hide done' })
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')

  const before = await toggle.boundingBox()
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  expect(await toggle.boundingBox()).toEqual(before)
  await expect(row(shipped)).toHaveCount(0)
  await expect(row(pending)).toBeVisible()

  await browser.reload()
  await expect(
    screen.getByRole('button', { name: 'Hide done' })
  ).toHaveAttribute('aria-pressed', 'true', { timeout: 30_000 })
  await expect(row(shipped)).toHaveCount(0)
  await expect(row(pending)).toBeVisible()

  await screen.getByTestId('forum-filter-closed').click()
  await expect(row(shipped)).toBeVisible()

  await screen.getByTestId('forum-filter-all').click()
  await screen.getByRole('button', { name: 'Hide done' }).click()
  await expect(row(shipped)).toBeVisible()
})
