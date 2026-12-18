import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user posts with free tags, sees them on the row and the card, and filters the list by a tag', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Forum tags ${stamp}`
  const tagged = `Slow start ${stamp}`
  const plain = `Plain post ${stamp}`
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('create-room').click()
  await screen.getByTestId('create-forum').click()
  await screen.getByTestId('create-name').fill(name)
  await screen.getByTestId('create-submit').click()
  await expect(screen.getByRole('heading', { level: 1, name })).toBeVisible({
    timeout: 30_000
  })

  await screen.getByTestId('forum-new-post').click()
  await screen.getByTestId('forum-form-title').fill(tagged)
  const tags = screen.getByRole('combobox', { name: 'Tags' })
  await tags.fill('Android')
  await tags.press('Enter')
  await tags.fill('perf')
  await tags.press('Enter')
  await expect(screen.getByTestId('forum-form-tag')).toHaveCount(2)
  await screen.getByTestId('forum-form-submit').click()
  await expect(
    screen.getByTestId('forum-post-open').filter({ hasText: tagged })
  ).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('forum-new-post').click()
  await screen.getByTestId('forum-form-title').fill(plain)
  await screen.getByTestId('forum-form-submit').click()
  await expect(
    screen.getByTestId('forum-post-open').filter({ hasText: plain })
  ).toBeVisible({ timeout: 30_000 })

  const row = screen.getByTestId('forum-post-open').filter({ hasText: tagged })
  await expect(row.getByTestId('forum-post-tag')).toHaveText([
    'Android',
    'perf'
  ])

  await screen.getByTestId('forum-filter-tag-android').click()
  await expect(
    screen.getByTestId('forum-post-open').filter({ hasText: plain })
  ).toHaveCount(0)
  await expect(row).toBeVisible()

  await row.click()
  await expect(
    screen.getByTestId('forum-post-card').getByTestId('forum-post-tag')
  ).toHaveText(['Android', 'perf'])

  await screen.getByTestId('forum-filter-all').click()
  await expect(
    screen.getByTestId('forum-post-open').filter({ hasText: plain })
  ).toBeVisible()
})
