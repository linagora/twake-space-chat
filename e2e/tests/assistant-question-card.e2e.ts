// The yes/no question of the assistant as a card over the app (D192), a
// shortcut to the assistant room: shown whatever page is open, hidden in the
// assistant room, answered once, closed by × or Escape. Bob plays the
// assistant of alice and marks his questions as the harness does.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { bobIsTheAssistant, openRoom, signIn } from './flows'
import { bobAsks, bobReadsLastContent, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the card shows the question over the app, « Yes » answers it once, Open goes to the assistant room', async fixtures => {
  const { app, browser, screen } = fixtures
  const name = `Card ${String(Date.now())}`
  // The assistant room: the direct room with bob, encrypted
  const roomId = await createRoom(name, 'Bonjour', [], { encrypted: true })
  await bobIsTheAssistant(fixtures)
  // The client in the page, as where there is no shared worker (D19): the
  // routes of the page do not see the requests of a shared worker
  await browser.addInitScript('delete window.SharedWorker')
  const start = Date.now() + 24 * 60 * 60 * 1000
  await bobAsks(roomId, 'Shall I invite Michel?', undefined, {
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
  await bobAsks(roomId, 'Shall I book a room?')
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
    .poll(() => bobReadsLastContent(roomId), { timeout: 15_000 })
    .toMatchObject({ body: 'yes' })
  await openRoom(fixtures, name)
  await expect(screen.getByTestId('question-answers')).toHaveCount(0)
})

test('the card hides the text when the notification text is off', async fixtures => {
  const { browser, screen } = fixtures
  const name = `Card hidden ${String(Date.now())}`
  const roomId = await createRoom(name, 'Bonjour', [], { encrypted: true })
  await bobIsTheAssistant(fixtures)
  await browser.addInitScript('delete window.SharedWorker')
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  // A shared screen: the notifications show the person, never the text
  await browser.evaluate(() => {
    localStorage.setItem(
      'twake-chat.notifications',
      JSON.stringify({ showText: false })
    )
  })
  await bobAsks(roomId, 'Secret plan?')
  const card = screen.getByTestId('assistant-question-card')
  await expect(card).toBeVisible({ timeout: 30_000 })
  await expect(card.getByTestId('question-body')).toHaveCount(0)
  await card.getByTestId('question-card-close').click()
  await expect(card).toHaveCount(0)
})
