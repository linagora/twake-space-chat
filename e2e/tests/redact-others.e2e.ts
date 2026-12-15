// A moderator deletes the messages of others (DECISION.md D77): alice, admin of
// her room, deletes one message of bob with a reason, then two more in a bulk.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobReads, bobSays, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('an admin deletes a message of someone else, then two more in one go', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Redact others ${stamp}`
  const roomId = await createRoom(name, `Spam ${stamp}`)
  await bobSays(roomId, `Rude ${stamp}`)
  await bobSays(roomId, `Rude again ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const message = (text: string) =>
    screen.getByTestId('message').filter({ hasText: `${text} ${stamp}` })
  await expect(message('Rude again')).toBeVisible({ timeout: 30_000 })

  // One message of bob: the confirmation says it is someone else's
  await message('Spam').getByTestId('message-hover').hover()
  await message('Spam').getByTestId('message-more').click()
  await screen.getByTestId('message-delete').click()
  await expect(screen.getByRole('dialog')).toContainText('someone else')
  // A plain confirmation, no reason asked (decision of 2026-10-20)
  await expectNoAxeViolations(browser)
  await screen.getByTestId('confirm').click()
  await expect(message('Spam')).toHaveCount(0, { timeout: 30_000 })

  // Two more, from the multi-select
  await message('Rude').first().getByTestId('message-hover').hover()
  await message('Rude').first().getByTestId('message-more').click()
  await screen.getByTestId('message-select').click()
  await message('Rude again').click()
  await screen.getByTestId('bulk-delete').click()
  await screen.getByTestId('confirm').click()
  await expect(message('Rude')).toHaveCount(0, { timeout: 30_000 })

  // Gone for bob too
  const seen = await bobReads(roomId)
  expect(seen.some(body => body.includes(stamp))).toBe(false)
})

test('the text of a deleted message is no longer in the live region', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Live region ${stamp}`
  const roomId = await createRoom(name, `First ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const live = screen.getByRole('status').filter({ hasText: /bob: /i })
  // The room is loaded first: the message it opens on is never announced
  await expect(
    screen.getByTestId('message').filter({ hasText: `First ${stamp}` })
  ).toBeVisible({ timeout: 30_000 })

  // A new message of bob is announced
  await bobSays(roomId, `Oops ${stamp}`)
  await expect(live).toContainText(`Oops ${stamp}`, { timeout: 30_000 })

  // Alice deletes it: nothing of it stays announced
  const message = screen
    .getByTestId('message')
    .filter({ hasText: `Oops ${stamp}` })
  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByTestId('message-delete').click()
  await screen.getByTestId('confirm').click()
  await expect(message).toHaveCount(0, { timeout: 30_000 })
  await expect(screen.getByText(`Oops ${stamp}`)).toHaveCount(0)
})
