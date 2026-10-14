// The yes/no question of the assistant as a card over the app (D192), a
// shortcut to the assistant room: shown whatever page is open, hidden in the
// assistant room, answered once, closed by × or Escape. A new user plays the
// assistant of alice and marks the questions as the harness does.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import type { Fixtures } from './flows'
import { signIn } from './flows'
import {
  aliceDirectRoomWithStranger,
  lastContentAs,
  strangerAsks
} from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

/** Alice's assistant: ToM, answered here, says so; its direct room. */
async function withAssistant({ browser }: Fixtures): Promise<{
  roomId: string
  stranger: string
}> {
  const { roomId, strangerId, stranger } = await aliceDirectRoomWithStranger()
  await browser.route('http://127.0.0.1:3001/_twake/v1/bots/me', route =>
    route.fulfill({
      status: 200,
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': 'authorization, content-type',
        'access-control-allow-methods': 'GET, POST'
      },
      json: { userId: strangerId, deviceId: 'A', masterKey: 'none' }
    })
  )
  // The client in the page, as where there is no shared worker (D19): the
  // routes of the page do not see the requests of a shared worker
  await browser.addInitScript('delete window.SharedWorker')
  return { roomId, stranger }
}

test('the card shows the question over the app, « Yes » answers it once, Open goes to the assistant room', async fixtures => {
  const { app, browser, screen } = fixtures
  const { roomId, stranger } = await withAssistant(fixtures)
  const start = Date.now() + 24 * 60 * 60 * 1000
  await strangerAsks(stranger, roomId, 'Shall I invite Michel?', {
    kind: 'meeting',
    start_ts: start,
    end_ts: start + 30 * 60 * 1000,
    with: ['@michel:localhost'],
    title: 'Call with Michel'
  })
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  // Over the room list, not in the assistant room
  const card = screen.getByTestId('assistant-question-card')
  await expect(card).toBeVisible({ timeout: 30_000 })
  await expect(card.getByTestId('question-title')).toHaveText(
    'Call with Michel'
  )
  await expect(card.getByTestId('question-body')).toHaveText(
    'Shall I invite Michel?'
  )
  await expectNoAxeViolations(browser)

  // Escape closes it, and it stays closed
  await browser.keyboard.press('Escape')
  await expect(card).toHaveCount(0)

  // A new question: Open goes to the assistant room, where the card is not
  // shown (its buttons are under the message)
  await strangerAsks(stranger, roomId, 'Shall I book a room?')
  await expect(card).toBeVisible({ timeout: 30_000 })
  await card.getByTestId('question-card-open').click()
  await expect(screen.getByTestId('composer-input')).toBeVisible()
  await expect(card).toHaveCount(0)
  await app.open('/')
  await expect(card).toBeVisible({ timeout: 30_000 })

  // « Yes » answers: the card goes and the room holds « yes »
  await card.getByTestId('question-card-yes').click()
  await expect(card).toHaveCount(0)
  await expect
    .poll(() => lastContentAs(stranger, roomId), { timeout: 15_000 })
    .toMatchObject({ body: 'yes' })
})

test('the card hides the text when the notification text is off', async fixtures => {
  const { screen } = fixtures
  const { roomId, stranger } = await withAssistant(fixtures)
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  // A shared screen: the notifications show the person, never the text
  await fixtures.browser.evaluate(() => {
    localStorage.setItem(
      'twake-chat.notifications',
      JSON.stringify({ showText: false })
    )
  })
  await strangerAsks(stranger, roomId, 'Secret plan?')
  const card = screen.getByTestId('assistant-question-card')
  await expect(card).toBeVisible({ timeout: 30_000 })
  await expect(card.getByTestId('question-body')).toHaveCount(0)
  await card.getByTestId('question-card-close').click()
  await expect(card).toHaveCount(0)
})
