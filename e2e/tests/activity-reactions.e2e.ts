// Reactions of others on the messages of the user, in the activity view
// (DECISION.md D58): the emoji, who, the message, and a click opens it.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { aliceSays, bobReacts, bobSays, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a reaction of bob on a message of alice shows in the activity view', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Reactions ${stamp}`
  const roomId = await createRoom(name, `Hello ${stamp}`)
  const eventId = await aliceSays(roomId, `Mine ${stamp}`)
  await bobReacts(roomId, eventId, '👍')
  await signIn({ app, browser, screen })

  await screen.getByTestId('nav-activity').click()
  const row = screen.getByTestId('activity-reaction').filter({ hasText: name })
  await expect(row).toBeVisible({ timeout: 30_000 })
  await expect(row).toContainText('👍')
  await expect(row).toContainText(`Mine ${stamp}`)
  // The name starts with a capital letter (D209)
  await expect(row).toContainText('Bob')

  await row.click()
  await expect(screen.getByTestId('timeline')).toContainText(`Mine ${stamp}`)
})

test('a reaction on a message that heads a thread shows once', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Thread reaction ${stamp}`
  const roomId = await createRoom(name, `Hello ${stamp}`)
  const eventId = await aliceSays(roomId, `Root ${stamp}`)
  await bobSays(roomId, `Reply ${stamp}`, eventId)
  await bobReacts(roomId, eventId, '🎉')
  await signIn({ app, browser, screen })

  await screen.getByTestId('nav-activity').click()
  const rows = screen.getByTestId('activity-reaction').filter({ hasText: name })
  await expect(rows.first()).toBeVisible({ timeout: 30_000 })
  await expect(rows).toHaveCount(1)
})
