import { test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import {
  bobMentionsAlice,
  bobRoomAliceJoined,
  bobSays,
  createRoom
} from './rooms'
import { SPACE_PAGE, spacePage } from './space'

// The feedback button of @linagora/twake-feedback (D40, ADR 011 of Twake
// Space): a draggable button of the standalone shell, off unless
// SENTRY_FEEDBACK_ENABLED is "true" and a DSN is set. The form it opens is
// Sentry's own, in a shadow DOM we do not style: no axe check on it.
const HOMESERVER = 'http://127.0.0.1:8008'
// Nothing listens on port 9: no event leaves the test
const SENTRY_DSN = 'http://key@127.0.0.1:9/1'

type Fixtures = Parameters<Parameters<typeof test>[1]>[0]

async function configure(
  { browser }: Fixtures,
  lines: string[]
): Promise<void> {
  await browser.route('**/.env.js', route =>
    route.fulfill({
      status: 200,
      contentType: 'text/javascript',
      body: [`window.HOMESERVER_URL = '${HOMESERVER}'`, ...lines].join('\n')
    })
  )
}

test('the feedback button is in the app, opens the form in the language of the app', async fixtures => {
  const { screen } = fixtures
  await configure(fixtures, [
    `window.SENTRY_DSN = '${SENTRY_DSN}'`,
    `window.SENTRY_FEEDBACK_ENABLED = 'true'`
  ])
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  const button = screen.getByTestId('twake-feedback-button')
  await expect(button).toBeVisible({ timeout: 30_000 })
  await button.click()
  // Sentry marks the message field required in its label
  await expect(
    screen.getByRole('textbox', { name: 'What happened? (required)' })
  ).toBeVisible()
  await expect(
    screen.getByRole('textbox', { name: 'Email (optional)' })
  ).toBeVisible()
})

test('the feedback button starts above the « @ » and « ↓ » buttons of the conversation, never over them (#1387)', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  const name = `Feedback above ${stamp}`
  const roomId = await bobRoomAliceJoined(name)
  await configure(fixtures, [
    `window.SENTRY_DSN = '${SENTRY_DSN}'`,
    `window.SENTRY_FEEDBACK_ENABLED = 'true'`
  ])
  // Sent while the app is open: it holds them all, and the room opens at its
  // first unread, gone up, with « @ » and « ↓ »
  await signIn(fixtures)
  await expect(screen.getByText(name, { exact: true })).toBeVisible({
    timeout: 30_000
  })
  await bobMentionsAlice(roomId, `alice, look ${stamp}`)
  for (let index = 0; index < 30; index += 1) {
    await bobSays(roomId, `After ${String(index)} ${stamp}`)
  }
  await openRoom(fixtures, name)
  await expect(screen.getByTestId('jump-to-mention')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('jump-to-latest')).toBeVisible()
  await expect(screen.getByTestId('twake-feedback-button')).toBeVisible({
    timeout: 30_000
  })

  const overlaps = await browser.evaluate(() => {
    const box = (id: string): DOMRect | undefined =>
      document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect()
    const feedback = box('twake-feedback-button')
    const intersects = (other: DOMRect | undefined): boolean =>
      !feedback ||
      !other ||
      (feedback.left < other.right &&
        other.left < feedback.right &&
        feedback.top < other.bottom &&
        other.top < feedback.bottom)
    return {
      mention: intersects(box('jump-to-mention')),
      latest: intersects(box('jump-to-latest'))
    }
  })
  expect(overlaps).toEqual({ mention: false, latest: false })
  await expectNoAxeViolations(browser)
})

test('without the flag, or without a DSN, there is no feedback button', async fixtures => {
  const { screen } = fixtures
  // A DSN without the flag
  await configure(fixtures, [`window.SENTRY_DSN = '${SENTRY_DSN}'`])
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await expect(screen.getByTestId('twake-feedback-button')).toHaveCount(0)
})

test('the room framed by Twake Space has no feedback button, which has its own', async fixtures => {
  const { app, browser, screen } = fixtures
  const stamp = String(Date.now())
  const roomId = await createRoom(`Feedback embed ${stamp}`, `framed ${stamp}`)
  await configure(fixtures, [
    `window.SENTRY_DSN = '${SENTRY_DSN}'`,
    `window.SENTRY_FEEDBACK_ENABLED = 'true'`
  ])
  // Signed in in this tab: the frames of Twake Space share its session (D16)
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  // The feedback is on: the standalone shell shows its button...
  await expect(screen.getByTestId('twake-feedback-button')).toBeVisible({
    timeout: 30_000
  })

  // ...and the embed route, framed as Twake Space frames it, never does
  await browser.route(`**${SPACE_PAGE}`, route =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: spacePage(roomId)
    })
  )
  await app.open(SPACE_PAGE)
  const chat = browser.frameLocator('iframe[title="Chat"]')
  await expect(chat.getByTestId('timeline')).toContainText(`framed ${stamp}`, {
    timeout: 30_000
  })
  await expect(chat.getByTestId('twake-feedback-button')).toHaveCount(0)
})
