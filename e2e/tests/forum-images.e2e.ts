import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const PHOTO = new URL('../fixtures/photo.png', import.meta.url).pathname

test('a user posts a bug with a picture, sees it on the post, and answers in the post with another picture', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Forum pictures ${stamp}`
  const title = `Layout broken ${stamp}`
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
  await screen.getByTestId('forum-form-title').fill(title)
  await screen.getByTestId('forum-form-kind-bug').click()
  await screen.getByTestId('forum-form-text').fill('See the picture')
  await expect(screen.getByRole('button', { name: 'Add image' })).toBeVisible()
  await screen.getByTestId('forum-form-image').setInputFiles(PHOTO)
  await expect(screen.getByText('photo.png')).toBeVisible()
  await screen.getByTestId('forum-form-submit').click()

  const row = screen.getByTestId('forum-post-open').filter({ hasText: title })
  await expect(row).toBeVisible({ timeout: 30_000 })
  await row.click()
  const card = screen.getByTestId('forum-post-card')
  await expect(card.getByRole('heading', { name: title })).toBeVisible()
  await expect(
    card.getByRole('button', { name: 'Open photo.png' })
  ).toBeVisible({ timeout: 30_000 })
  await expect(card.getByText('See the picture')).toBeVisible()

  await screen.getByTestId('composer-file').setInputFiles(PHOTO)
  await expect(screen.getByTestId('composer-attachment')).toBeVisible()
  await screen.getByRole('button', { name: 'Send' }).click()
  await expect(
    screen.getByRole('button', { name: 'Open photo.png' })
  ).toHaveCount(2, { timeout: 30_000 })
})

test('a user removes the picture of a new post before sending it, and the post has none', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Forum no picture ${stamp}`
  const title = `Text only ${stamp}`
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
  await screen.getByTestId('forum-form-title').fill(title)
  await screen.getByTestId('forum-form-image').setInputFiles(PHOTO)
  await expect(screen.getByText('photo.png')).toBeVisible()
  await screen.getByRole('button', { name: /remove image/i }).click()
  await expect(screen.getByText('photo.png')).toHaveCount(0)
  await screen.getByTestId('forum-form-submit').click()

  const row = screen.getByTestId('forum-post-open').filter({ hasText: title })
  await expect(row).toBeVisible({ timeout: 30_000 })
  await row.click()
  await expect(
    screen.getByTestId('forum-post-card').getByRole('button', {
      name: /^Open /
    })
  ).toHaveCount(0)
})
