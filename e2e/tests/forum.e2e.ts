import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { type Fixtures, openRoom, signIn } from './flows'
import {
  aliceReadsUpToLast,
  aliceSays,
  bobSays,
  bobSends,
  createRoom,
  findRoomId,
  inviteAs,
  joinAs,
  login
} from './rooms'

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

  await screen.getByTestId('create-room').click()
  await screen.getByTestId('create-forum').click()
  await screen.getByTestId('create-name').fill(name)
  await screen.getByTestId('create-submit').click()
  await expect(screen.getByRole('heading', { level: 1, name })).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('forum-new-post')).toBeVisible()
  await expect(screen.getByTestId('composer-input')).toHaveCount(0)
  await expect(screen.getByTestId('forum-empty')).toBeVisible()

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

  const roomId = await findRoomId(name)
  const alice = await login('alice')
  const bob = await login('bob')
  await inviteAs(alice, roomId, '@bob:localhost')
  await joinAs(bob, roomId)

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
  await expect(
    screen.getByRole('button', { name: `Vote for ${title}` })
  ).toHaveAttribute('aria-pressed', 'true')
  await expect(screen.getByTestId('forum-status-menu')).toHaveCount(0)

  await screen
    .getByRole('textbox', { name: /reply/i })
    .fill(`Same here on Safari ${stamp}`)
  await screen.getByRole('button', { name: 'Send' }).click()
  await expect(
    screen.getByText(`Same here on Safari ${stamp}`).first()
  ).toBeVisible({ timeout: 30_000 })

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

test('the owner types a post without losing the focus, mentions a member in its thread, marks it done and finds it under Closed', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Forum polish ${stamp}`
  const title = `Export drops the last row ${stamp}`
  const fixtures = { app, browser, screen }
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('create-room').click()
  await screen.getByTestId('create-forum').click()
  await screen.getByTestId('create-name').fill(name)
  await screen.getByTestId('create-submit').click()
  await expect(screen.getByRole('heading', { level: 1, name })).toBeVisible({
    timeout: 30_000
  })
  const roomId = await findRoomId(name)
  await inviteAs(await login('alice'), roomId, '@bob:localhost')
  await joinAs(await login('bob'), roomId)

  await screen.getByTestId('forum-new-post').click()
  await screen.getByTestId('forum-form-title').fill(title)
  const description = screen.getByTestId('forum-form-text')
  await description.click()
  await description.pressSequentially('The last line is missing')
  await expect(description).toBeFocused()
  await expect(description).toHaveValue('The last line is missing')
  await screen.getByTestId('forum-form-submit').click()
  await screen.getByTestId('forum-post-open').filter({ hasText: title }).click()

  const reply = screen.getByRole('textbox', { name: /reply/i })
  await reply.click()
  await reply.pressSequentially('@bo')
  await expect(screen.getByTestId('mention-suggestion')).toContainText('bob')
  await screen.getByTestId('mention-suggestion').click()
  await screen.getByRole('button', { name: 'Send' }).click()
  await expect(screen.getByText(/bob/i).last()).toBeVisible({
    timeout: 30_000
  })

  await screen.getByTestId('forum-mark-done').click()
  await expect(screen.getByTestId('forum-post-status').first()).toHaveText(
    'Done',
    { timeout: 30_000 }
  )
  await expect(screen.getByTestId('forum-mark-done')).toHaveCount(0)
  await screen.getByTestId('forum-filter-open').click()
  await expect(
    screen.getByTestId('forum-post-open').filter({ hasText: title })
  ).toHaveCount(0)
  await screen.getByTestId('forum-filter-closed').click()
  await expect(
    screen.getByTestId('forum-post-open').filter({ hasText: title })
  ).toBeVisible()
  await screen.getByTestId('forum-filter-all').click()
  await expect(
    screen.getByTestId('forum-post-open').filter({ hasText: title })
  ).toBeVisible()
})

async function createForum(
  { screen }: Pick<Fixtures, 'screen'>,
  name: string
): Promise<string> {
  await screen.getByTestId('create-room').click()
  await screen.getByTestId('create-forum').click()
  await screen.getByTestId('create-name').fill(name)
  await screen.getByTestId('create-submit').click()
  await expect(screen.getByRole('heading', { level: 1, name })).toBeVisible({
    timeout: 30_000
  })
  const roomId = await findRoomId(name)
  await inviteAs(await login('alice'), roomId, '@bob:localhost')
  await joinAs(await login('bob'), roomId)
  return roomId
}

test('a thread window keeps its size and its composer on a forum page, folds and unfolds there', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Window before forum ${stamp}`
  const forum = `Forum window ${stamp}`
  const reply = `Forum window reply ${stamp}`
  await createRoom(room, `Forum window root ${stamp}`, [reply])
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await createForum({ screen }, forum)
  await openRoom({ screen }, room)
  await screen
    .getByTestId('timeline')
    .first()
    .getByTestId('thread-card')
    .click({ timeout: 30_000 })
  const threadWindow = screen.getByTestId('thread-panel')
  await expect(threadWindow).toContainText(reply, { timeout: 30_000 })

  await openRoom({ screen }, forum)
  await expect(screen.getByTestId('forum-new-post')).toBeVisible()
  await expect(screen.getByTestId('composer-input')).toHaveCount(0)
  await new Promise(resolve => setTimeout(resolve, 2000))
  await expect(threadWindow).toBeVisible()
  const box = await threadWindow.boundingBox()
  expect(box?.height ?? 0).toBeGreaterThan(300)
  await expect(threadWindow.getByTestId('composer')).toBeVisible()

  await threadWindow
    .getByRole('button', { name: 'Minimize the thread' })
    .click()
  await expect(threadWindow).toHaveAttribute('data-minimized', 'true')
  await threadWindow.getByRole('button', { name: 'Restore the thread' }).click()
  await expect(threadWindow).toHaveAttribute('data-minimized', 'false')
  await expect(threadWindow.getByTestId('composer')).toBeVisible()
  expect((await threadWindow.boundingBox())?.height ?? 0).toBeGreaterThan(300)
})

test('the unread of a forum goes away once the user opens it and a post', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const forum = `Forum unread ${stamp}`
  const elsewhere = `Forum unread elsewhere ${stamp}`
  const title = `Sync loses a note ${stamp}`
  await createRoom(elsewhere, `Elsewhere root ${stamp}`)
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  const roomId = await createForum({ screen }, forum)
  await openRoom({ screen }, elsewhere)

  const postId = await bobSends(roomId, 'm.room.message', {
    msgtype: 'm.text',
    body: `${title}\n\nIt happens twice`,
    'app.twake.chat.forum_post': { title, kind: 'bug' }
  })
  await aliceReadsUpToLast(roomId)
  await aliceSays(roomId, `Alice in the post ${stamp}`, postId)
  await bobSays(roomId, `Bob answers in the post ${stamp}`, postId)
  await bobSends(roomId, 'm.room.message', {
    msgtype: 'm.text',
    body: `Another post ${stamp}`,
    'app.twake.chat.forum_post': {
      title: `Another post ${stamp}`,
      kind: 'idea'
    }
  })
  const row = screen.getByTestId('room-row').filter({ hasText: forum })
  await expect(row.getByTestId('unread-badge')).toHaveCount(1, {
    timeout: 30_000
  })
  await expect(row.getByRole('img', { name: /thread/i })).toHaveCount(1)

  await openRoom({ screen }, forum)
  await screen.getByTestId('forum-post-open').filter({ hasText: title }).click()
  await expect(
    screen.getByText(`Bob answers in the post ${stamp}`).first()
  ).toBeVisible({ timeout: 30_000 })
  await expect(row.getByTestId('unread-badge')).toHaveCount(0, {
    timeout: 30_000
  })
  await expect(row.getByRole('img', { name: /thread/i })).toHaveCount(0, {
    timeout: 30_000
  })
})
