// The yes/no question of the assistant as a card over the app (D193), a
// shortcut to the assistant room: shown whatever page is open, hidden in the
// assistant room, answered once, closed by × or Escape (focus in the card). A new user plays the
// assistant of alice and marks the questions as the harness does.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import type { Fixtures } from './flows'
import { signIn } from './flows'
import {
  aliceDirectRoomWithStranger,
  createRoom,
  lastContentAs,
  strangerAsks
} from './rooms'
import { answerAsAssistant } from './sideService'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

/** Alice's assistant: the harness, answered here, says so; its direct room. */
async function withAssistant(fixtures: Fixtures): Promise<{
  roomId: string
  stranger: string
}> {
  const { roomId, strangerId, stranger } = await aliceDirectRoomWithStranger()
  await answerAsAssistant(fixtures, {
    userId: strangerId,
    deviceId: 'A',
    masterKey: 'none'
  })
  // The client in the page, as where there is no shared worker (D19): the
  // routes of the page do not see the requests of a shared worker
  await fixtures.browser.addInitScript('delete window.SharedWorker')
  return { roomId, stranger }
}

test('the card shows the question over the app, « Yes » answers it once, Open goes to the assistant room', async ({
  app,
  browser,
  screen
}) => {
  const { roomId, stranger } = await withAssistant({ app, browser, screen })
  const start = Date.now() + 24 * 60 * 60 * 1000
  // The room of the meeting: bob is named by his name, never by his id
  const meetingRoom = await createRoom(`Meeting ${String(Date.now())}`, 'hi')
  await strangerAsks(stranger, roomId, 'Shall I invite Michel?', {
    kind: 'meeting',
    room_id: meetingRoom,
    start_ts: start,
    end_ts: start + 30 * 60 * 1000,
    with: ['@bob:localhost'],
    title: 'Call with Michel'
  })
  await signIn({ app, browser, screen })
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
  await expect(card).toContainText('bob · tomorrow')
  await expect(card).not.toContainText('@bob:localhost')
  await expectNoAxeViolations(browser)

  // Escape closes it from inside the card, and it stays closed
  await card.getByTestId('question-card-open').focus()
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

test('the card hides the question, with Yes / No, when the notification text is off', async ({
  app,
  browser,
  screen
}) => {
  const { roomId, stranger } = await withAssistant({ app, browser, screen })
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  // A shared screen: the notifications show the person, never the text
  await browser.evaluate(() => {
    localStorage.setItem(
      'twake-chat.notifications',
      JSON.stringify({ showText: false })
    )
  })
  await strangerAsks(stranger, roomId, 'Secret plan?')
  const card = screen.getByTestId('assistant-question-card')
  await expect(card).toBeVisible({ timeout: 30_000 })
  // Nothing of the question, nothing to answer: only a way to the room
  await expect(card.getByTestId('question-title')).toHaveText(
    'Your assistant has a question'
  )
  await expect(card).not.toContainText('Secret plan?')
  await expect(card.getByTestId('question-body')).toHaveCount(0)
  await expect(card.getByTestId('question-card-yes')).toHaveCount(0)
  await expect(card.getByTestId('question-card-no')).toHaveCount(0)
  await expect(card.getByTestId('question-card-open')).toBeVisible()
  await card.getByTestId('question-card-close').click()
  await expect(card).toHaveCount(0)
})

test('two open questions stack, the newest in front, the next one comes forward', async ({
  app,
  browser,
  screen
}) => {
  const assistant = await withAssistant({ app, browser, screen })
  // The creator of the platform has a direct room of his own with alice
  const creator = await aliceDirectRoomWithStranger()
  await browser.route('**/.env.js', route =>
    route.fulfill({
      status: 200,
      contentType: 'text/javascript',
      body: [
        "window.HOMESERVER_URL = 'http://127.0.0.1:8008'",
        `window.ASSISTANT_CREATOR_USER_ID = '${creator.strangerId}'`
      ].join('\n')
    })
  )
  await strangerAsks(assistant.stranger, assistant.roomId, 'Older question?', {
    title: 'Older'
  })
  await new Promise(resolve => setTimeout(resolve, 1500))
  await strangerAsks(creator.stranger, creator.roomId, 'Newer question?', {
    title: 'Newer'
  })
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  const front = screen.getByTestId('assistant-question-card')
  await expect(front.getByTestId('question-title')).toHaveText('Newer', {
    timeout: 30_000
  })
  // Behind it, only seen: not read, not reached
  const behind = screen.getByTestId('assistant-question-card-behind')
  await expect(behind).toHaveAttribute('aria-hidden', 'true')
  await expect(behind).toHaveAttribute('inert', '')
  await expectNoAxeViolations(browser)

  // Closing the front one brings the other forward
  await front.getByTestId('question-card-close').click()
  await expect(front.getByTestId('question-title')).toHaveText('Older')
  await expect(
    screen.getByTestId('assistant-question-card-behind')
  ).toHaveCount(0)
  await browser.keyboard.press('Escape')
  await expect(front).toHaveCount(0)
})

test('a closed question does not come back after a reload', async ({
  app,
  browser,
  screen
}) => {
  const { roomId, stranger } = await withAssistant({ app, browser, screen })
  await strangerAsks(stranger, roomId, 'Shall I close it?')
  await signIn({ app, browser, screen })
  const card = screen.getByTestId('assistant-question-card')
  await expect(card).toBeVisible({ timeout: 30_000 })
  await card.getByTestId('question-card-close').click()
  await expect(card).toHaveCount(0)

  // Stored in the account data: gone for good, not only for this page load.
  // Control: a new question shows after the reload, so the lists are loaded
  await app.open('/')
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await strangerAsks(stranger, roomId, 'Another one?')
  await expect(card).toBeVisible({ timeout: 30_000 })
  await expect(card.getByTestId('question-body')).toHaveText('Another one?')
})

test('the setting « Questions in a pop-up » off keeps the card away', async ({
  app,
  browser,
  screen
}) => {
  const { roomId, stranger } = await withAssistant({ app, browser, screen })
  await strangerAsks(stranger, roomId, 'Anybody there?')
  await signIn({ app, browser, screen })
  const card = screen.getByTestId('assistant-question-card')
  // Control: on by default, the question floats
  await expect(card).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-assistant').click()
  await screen.getByTestId('toggle-question-popups').click()
  await expect(screen.getByTestId('toggle-question-popups')).not.toBeChecked()
  // Off: the card goes, and stays away after a reload
  await expect(card).toHaveCount(0)
  await app.open('/')
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await expect(card).toHaveCount(0)
})
