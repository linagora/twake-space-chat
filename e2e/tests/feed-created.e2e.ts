// A feed made from the Create page (D187): only its moderators post. The
// rule is the room's power levels, so the server refuses a follower, and the
// app shows him a disabled field.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn } from './flows'
import {
  bobSays,
  findRoomId,
  joinAs,
  login,
  putRoomState,
  readRoomState
} from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a feed made from the Create page lets its owner post, its followers read only, and a new moderator post', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Feed ${stamp}`
  const post = `First news ${stamp}`
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('create-room').click()
  await screen.getByTestId('create-feed').click()
  await screen.getByTestId('create-name').fill(name)
  await screen.getByTestId('create-submit').click()
  await expect(screen.getByRole('heading', { level: 1, name })).toBeVisible({
    timeout: 30_000
  })

  // The owner posts
  await screen.getByTestId('composer-input').fill(post)
  await screen.getByTestId('composer-send').click()
  const sent = screen.getByTestId('message').filter({ hasText: post })
  await expect(sent).toBeVisible({ timeout: 30_000 })
  await expect(sent.getByTestId('message-sending')).toHaveCount(0, {
    timeout: 30_000
  })
  await expect(sent.getByTestId('message-failed')).toHaveCount(0)

  // She adds bob from the info
  await showRoomInfo({ screen })
  await screen.getByTestId('info-panel').getByTestId('invite-member').click()
  await screen.getByPlaceholder('Search contacts').fill('bob')
  await screen
    .getByTestId('add-member-option')
    .filter({ hasText: '@bob' })
    .click()
  await screen.getByTestId('add-members-submit').click()

  // Listed with the broadcasts
  await screen.getByTestId('room-view-broadcasts').click()
  await expect(
    screen.getByTestId('room-row').filter({ hasText: name })
  ).toBeVisible()
  await screen.getByTestId('room-view-all').click()

  // The rule is the room's: the server refuses a follower
  const roomId = await findRoomId(name)
  const levels = await readRoomState(roomId, 'm.room.power_levels', '')
  expect(Number(levels?.events_default)).toBeGreaterThan(
    Number(levels?.users_default ?? 0)
  )
  const bob = await login('bob')
  // Bob joins (as the app does at once, D248), and the server refuses him
  await expect
    .poll(
      () =>
        joinAs(bob, roomId).then(
          () => true,
          () => false
        ),
      { timeout: 30_000 }
    )
    .toBe(true)
  const refused = await bobSays(roomId, 'not allowed').then(
    () => '',
    (error: unknown) => String(error)
  )
  expect(refused).toContain('M_FORBIDDEN')

  // Bob, a follower in the app: he reads, and may not write
  await screen.getByTestId('app-bar-account').click()
  await screen.getByTestId('account-sign-out').click()
  await expect(screen.getByTestId('sign-in')).toBeVisible({ timeout: 30_000 })
  await signIn({ app, browser, screen }, 'bob')
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await openRoom({ screen }, name)
  await expect(
    screen.getByTestId('message').filter({ hasText: post })
  ).toBeVisible({ timeout: 30_000 })
  const field = screen.getByRole('textbox', {
    name: 'Only moderators can post in this room.'
  })
  await expect(field).toBeDisabled()

  // Made moderator, he posts
  const alice = await login('alice')
  await putRoomState(alice, roomId, 'm.room.power_levels', '', {
    ...levels,
    users: {
      ...(levels?.users as Record<string, number>),
      '@bob:localhost': 50
    }
  })
  const reply = `Bob moderates ${stamp}`
  await expect(screen.getByTestId('cannot-post')).toHaveCount(0, {
    timeout: 30_000
  })
  await screen.getByTestId('composer-input').fill(reply)
  await screen.getByTestId('composer-send').click()
  const bobSent = screen.getByTestId('message').filter({ hasText: reply })
  await expect(bobSent).toBeVisible({ timeout: 30_000 })
  await expect(bobSent.getByTestId('message-sending')).toHaveCount(0, {
    timeout: 30_000
  })
  await expect(bobSent.getByTestId('message-failed')).toHaveCount(0)
})
