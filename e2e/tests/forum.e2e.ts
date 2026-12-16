// A forum room (D945, Clément 2026-12-16): bugs and ideas as posts that
// people vote for and a moderator gives a status. The owner makes a forum
// from the Create page and posts a bug; a member looking for a duplicate
// finds it by searching and votes « Me too »; the owner gives it « Planned ».
// Nightly only (D616): written, never run on a pull request.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { findRoomId, inviteAs, joinAs, login } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user makes a forum and posts a bug, a member finds it by searching and votes, the owner sets it Planned', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Forum ${stamp}`
  const title = `Calendar widget loses focus ${stamp}`
  const fixtures = { app, browser, screen }
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  // Made from the Create page, next to the group chat and the broadcast
  await screen.getByTestId('create-room').click()
  await screen.getByTestId('create-forum').click()
  await screen.getByTestId('create-name').fill(name)
  await screen.getByTestId('create-submit').click()
  await expect(screen.getByRole('heading', { level: 1, name })).toBeVisible({
    timeout: 30_000
  })
  // The forum takes the place of the conversation
  await expect(screen.getByTestId('forum-new-post')).toBeVisible()
  await expect(screen.getByTestId('composer-input')).toHaveCount(0)
  await expect(screen.getByTestId('forum-empty')).toBeVisible()

  // A post: a title is required
  await screen.getByTestId('forum-new-post').click()
  await expect(screen.getByTestId('forum-form-submit')).toBeDisabled()
  await screen.getByTestId('forum-form-title').fill(title)
  await screen.getByTestId('forum-form-kind-bug').click()
  await screen
    .getByTestId('forum-form-text')
    .fill('The focus jumps back to the sidebar after each keystroke')
  await screen.getByTestId('forum-form-submit').click()
  const row = screen.getByTestId('forum-post-open').filter({ hasText: title })
  await expect(row).toBeVisible({ timeout: 30_000 })
  await expect(
    screen.getByRole('button', { name: `Vote for ${title}` })
  ).toHaveAttribute('aria-pressed', 'false')

  // Bob is a member
  const roomId = await findRoomId(name)
  const alice = await login('alice')
  const bob = await login('bob')
  await inviteAs(alice, roomId, '@bob:localhost')
  await joinAs(bob, roomId)

  // Bob looks for a duplicate before posting: he finds the bug
  await screen.getByTestId('app-bar-account').click()
  await screen.getByTestId('account-sign-out').click()
  await expect(screen.getByTestId('sign-in')).toBeVisible({ timeout: 30_000 })
  await signIn(fixtures, 'bob')
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await openRoom({ screen }, name)
  await expect(screen.getByTestId('forum-post-open')).toBeVisible({
    timeout: 30_000
  })
  await screen
    .getByRole('searchbox', { name: /Describe the bug or the idea/ })
    .fill('calendar widget focus keystroke')
  await expect(screen.getByTestId('forum-notice')).toContainText(
    'Already reported? 1 close post'
  )
  await expect(
    screen.getByTestId('forum-post-open').filter({ hasText: title })
  ).toBeVisible()

  // He opens it and says « Me too »
  await screen.getByTestId('forum-post-open').filter({ hasText: title }).click()
  await expect(
    screen.getByRole('heading', { name: title }).first()
  ).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('forum-me-too')).toContainText('Me too · 0')
  await screen.getByTestId('forum-me-too').click()
  await expect(screen.getByTestId('forum-me-too')).toContainText('Me too · 1', {
    timeout: 30_000
  })
  await expect(screen.getByTestId('forum-me-too')).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  // The list agrees
  await expect(
    screen.getByRole('button', { name: `Vote for ${title}` })
  ).toHaveAttribute('aria-pressed', 'true')
  // A member gives no status
  await expect(screen.getByTestId('forum-status-menu')).toHaveCount(0)

  // Bob adds to the thread of the post
  await screen
    .getByRole('textbox', { name: /reply/i })
    .fill(`Same here on Safari ${stamp}`)
  await screen.getByRole('button', { name: 'Send' }).click()
  await expect(
    screen.getByText(`Same here on Safari ${stamp}`).first()
  ).toBeVisible({ timeout: 30_000 })

  // The owner, a moderator, sees the vote and gives the status
  await screen.getByTestId('app-bar-account').click()
  await screen.getByTestId('account-sign-out').click()
  await expect(screen.getByTestId('sign-in')).toBeVisible({ timeout: 30_000 })
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await openRoom({ screen }, name)
  await screen.getByTestId('forum-post-open').filter({ hasText: title }).click()
  await expect(screen.getByTestId('forum-me-too')).toContainText('Me too · 1', {
    timeout: 30_000
  })
  await screen.getByTestId('forum-status-menu').click()
  await screen.getByTestId('forum-status-planned').click()
  await expect(screen.getByTestId('forum-post-status').first()).toHaveText(
    'Planned',
    { timeout: 30_000 }
  )
  // The list shows it on the row, and the post is no longer « not done »
  await expect(
    screen
      .getByTestId('forum-post-open')
      .filter({ hasText: title })
      .getByTestId('forum-post-status')
  ).toHaveText('Planned')
  await screen.getByTestId('forum-filter-open').click()
  await expect(
    screen.getByTestId('forum-post-open').filter({ hasText: title })
  ).toBeVisible()
})
