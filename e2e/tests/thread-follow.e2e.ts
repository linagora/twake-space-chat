// Follow, mute and unfollow a thread (DECISION.md D60): a thread of someone
// else, followed explicitly, shows in the activity view; muted, it writes a
// push rule; unfollowed, it leaves the activity view.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom, login } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user follows a thread of others, mutes it, then unfollows it', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const room = `Follow ${stamp}`
  const root = `Plan the trip ${stamp}`
  await createRoom(room, root, [`Dates? ${stamp}`])
  await signIn(fixtures)
  await openRoom(fixtures, room)

  await screen
    .getByTestId('timeline')
    .first()
    .getByTestId('thread-card')
    .click({ timeout: 30_000 })
  const panel = screen.getByTestId('thread-panel')
  await screen.getByTestId('open-activity').click()
  const card = screen.getByTestId('activity-thread').filter({ hasText: root })
  await expect(card).toHaveCount(0)

  // The activity view takes the place of the room: back to it
  await openRoom(fixtures, room)
  await screen
    .getByTestId('timeline')
    .first()
    .getByTestId('thread-card')
    .click()
  await panel.getByRole('button', { name: 'Follow the thread' }).click()
  await expect(
    panel.getByRole('button', { name: 'Unfollow the thread' })
  ).toBeVisible()
  await screen.getByTestId('open-activity').click()
  await expect(card).toBeVisible({ timeout: 30_000 })

  await card.click()
  await panel.getByRole('button', { name: 'Mute the thread' }).click()
  await expect(
    panel.getByRole('button', { name: 'Unmute the thread' })
  ).toBeVisible()
  const token = await login('alice')
  await expect
    .poll(async () => {
      const response = await fetch(
        'http://127.0.0.1:8008/_matrix/client/v3/pushrules/',
        { headers: { authorization: `Bearer ${token}` } }
      )
      return JSON.stringify(await response.json()).includes(
        'app.twake.chat.thread.'
      )
    })
    .toBe(true)

  await panel.getByRole('button', { name: 'Unfollow the thread' }).click()
  await screen.getByTestId('open-activity').click()
  await expect(card).toHaveCount(0)
})
