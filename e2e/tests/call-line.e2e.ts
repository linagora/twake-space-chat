// A call is one bubble of the conversation, with a status under its title
// (Clément, 2026-11-13; DECISION.md D577 for the inferred missed call): the
// rung one « Incoming Call · Missed » on the left, the one the user rang
// and cancelled « Outgoing Call · Canceled » on the right (the caller's
// client writes `app.twake.chat.call`). Design of D682: the icon alone, no
// disc; the arrow says « missed », « in » (incoming, answered) or « out »,
// and a received bubble stands in the column of the received bubbles.
// Written for the nightly run (D616).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn, startCall } from './flows'
import { bobRings, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a call nobody answered is a bubble « Incoming Call · Missed », on the left, with no actions', async ({
  app,
  browser,
  screen
}) => {
  const name = `Call line in ${String(Date.now())}`
  const roomId = await createRoom(name, 'Before the call')
  await signIn({ app, browser, screen })
  await bobRings(roomId)
  await openRoom({ screen }, name)

  const line = screen.getByTestId('call-line')
  await expect(line).toBeVisible({ timeout: 30_000 })
  await expect(line).toContainText('Incoming Call')
  await expect(screen.getByTestId('call-line-status')).toHaveText('Missed')
  await expect(screen.getByTestId('call-line-arrow')).toHaveAttribute(
    'data-direction',
    'missed'
  )
  await expect(screen.getByTestId('call-line-icon-audio')).toBeVisible()
  await expect(line).toHaveAttribute('data-own', 'false')
  await expect(line.getByRole('button')).toHaveCount(0)
  // Drawn once, never next to the old line of the Activity
  await expect(screen.getByTestId('notice-missedCall')).toHaveCount(0)
})

test('a call the user starts and leaves unanswered is « Outgoing Call · Canceled », on the right', async ({
  app,
  browser,
  screen
}) => {
  const name = `Call line out ${String(Date.now())}`
  await createRoom(name, 'Calling nobody')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await startCall({ screen })
  await screen.getByTestId('join-call').click()
  await expect(screen.getByTestId('call-stage')).toBeVisible({
    timeout: 60_000
  })
  await screen.getByTestId('leave-call').click()
  await expect(screen.getByTestId('call-stage')).toHaveCount(0)

  const line = screen.getByTestId('call-line')
  await expect(line).toBeVisible({ timeout: 30_000 })
  await expect(line).toContainText('Outgoing')
  await expect(screen.getByTestId('call-line-status')).toHaveText('Canceled')
  await expect(screen.getByTestId('call-line-arrow')).toHaveAttribute(
    'data-direction',
    'out'
  )
  await expect(line).toHaveAttribute('data-own', 'true')
})

test('a received call bubble stands in the column of the received bubbles', async ({
  app,
  browser,
  screen
}) => {
  const name = `Call line column ${String(Date.now())}`
  const roomId = await createRoom(name, 'Before the call')
  await signIn({ app, browser, screen })
  await bobRings(roomId)
  await openRoom({ screen }, name)

  const line = screen.getByTestId('call-line')
  await expect(line).toBeVisible({ timeout: 30_000 })
  const received = screen
    .getByTestId('message-bubble')
    .filter({ hasText: 'Before the call' })
  await expect(received).toBeVisible()
  const lineBox = (await line.boundingBox())!
  const receivedBox = (await received.boundingBox())!
  // Same left edge as a received bubble (after the column of the avatar)
  expect(Math.abs(lineBox.x - receivedBox.x)).toBeLessThanOrEqual(1)
})
