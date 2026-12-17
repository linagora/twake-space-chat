// The emoji of a status (Clément, 2026-12-15): the first grapheme of the
// `status_msg` of presence (`🏖️ On holiday`), set from the status dialog,
// shown beside the name of an author in a group and on the row of a direct room.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import {
  aliceMarksDirectWithBob,
  bobReadsStatusOf,
  bobSays,
  bobSetsStatus,
  createRoom
} from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user sets a status with an emoji, and can take the emoji off', async ({
  app,
  browser,
  screen
}) => {
  const text = `Focus ${String(Date.now())}`
  await signIn({ app, browser, screen })

  await screen.getByTestId('app-bar-account').click({ timeout: 30_000 })
  await screen.getByTestId('set-my-status').click()
  await screen.getByTestId('status-emoji').click()
  await screen.getByRole('button', { name: '😀', exact: true }).first().click()
  await screen.getByTestId('status-field').fill(text)
  await screen.getByTestId('status-save').click()
  await expect(screen.getByTestId('status-field')).toHaveCount(0)
  expect(await bobReadsStatusOf('@alice:localhost')).toBe(`😀 ${text}`)

  // Reopened: the emoji is on its button, the text alone in the field
  await screen.getByTestId('app-bar-account').click()
  await screen.getByTestId('set-my-status').click()
  await expect(screen.getByTestId('status-field')).toHaveValue(text)
  await expect(screen.getByTestId('status-emoji')).toContainText('😀')
  await screen.getByTestId('status-emoji').click()
  await screen.getByTestId('status-emoji-remove').click()
  await screen.getByTestId('status-save').click()
  await expect(screen.getByTestId('status-field')).toHaveCount(0)
  expect(await bobReadsStatusOf('@alice:localhost')).toBe(text)
})

test('in a group, the emoji of the status of an author shows beside their name', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Status emoji group ${stamp}`
  const roomId = await createRoom(name, 'Who is away?')
  await bobSetsStatus(`🏖️ On holiday ${stamp}`)
  await bobSays(roomId, `Me ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const message = screen
    .getByTestId('message')
    .filter({ hasText: `Me ${stamp}` })
  const emoji = message.getByTestId('author-status-emoji')
  await expect(emoji).toHaveText('🏖️', { timeout: 30_000 })
  // The whole status is its name
  await expect(emoji).toHaveAccessibleName(`🏖️ On holiday ${stamp}`)
})

test('the row of a direct room shows the emoji of the status of the other person', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Status emoji direct ${stamp}`
  const roomId = await createRoom(name, 'Are you there?')
  await aliceMarksDirectWithBob(roomId)
  await bobSetsStatus(`🏖️ On holiday ${stamp}`)
  await signIn({ app, browser, screen })

  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row.getByTestId('row-status-emoji')).toHaveText('🏖️', {
    timeout: 30_000
  })
  await openRoom({ screen }, name)
  // One to one: no emoji beside an author name, the row says it
  await expect(
    screen.getByRole('main').getByTestId('author-status-emoji')
  ).toHaveCount(0)
})
