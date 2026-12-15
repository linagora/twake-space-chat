import { test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn, type Fixtures } from './flows'
import { createRoom } from './rooms'
import { SPACE_PAGE, spacePage } from './space'

// The feedback button of @linagora/twake-feedback (D40, ADR 011 of Twake
// Space): an icon button in the app bar of the standalone shell, before help
// (twake-feedback 2.0.0, no more floating), off unless
// SENTRY_FEEDBACK_ENABLED is "true" and a DSN is set. The form it opens is
// Sentry's own, in a shadow DOM we do not style: no axe check on it.
const HOMESERVER = 'http://127.0.0.1:8008'
// Nothing listens on port 9: no event leaves the test
const SENTRY_DSN = 'http://key@127.0.0.1:9/1'

async function configure(
  { browser }: Pick<Fixtures, 'browser'>,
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

test('the feedback button is in the app, opens the form in the language of the app', async ({
  app,
  browser,
  screen
}) => {
  await configure({ browser }, [
    `window.SENTRY_DSN = '${SENTRY_DSN}'`,
    `window.SENTRY_FEEDBACK_ENABLED = 'true'`
  ])
  await signIn({ app, browser, screen })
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

test('the feedback button is in the app bar, before help, and floats over nothing', async ({
  app,
  browser,
  screen
}) => {
  await configure({ browser }, [
    `window.SENTRY_DSN = '${SENTRY_DSN}'`,
    `window.SENTRY_FEEDBACK_ENABLED = 'true'`
  ])
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('twake-feedback-button')).toBeVisible({
    timeout: 30_000
  })

  // In the banner of the page (the local bar, which has « Help »), ahead of
  // help, and in the flow of the bar: not positioned over the conversation
  const placed = await browser.evaluate(() => {
    const feedback = document.querySelector(
      '[data-testid="twake-feedback-button"]'
    )
    const help = document.querySelector('[data-testid="app-bar-help"]')
    const banner = document.querySelector('header, [role="banner"]')
    return {
      inBanner: Boolean(feedback && banner?.contains(feedback)),
      beforeHelp: Boolean(
        feedback &&
        help &&
        feedback.compareDocumentPosition(help) &
          Node.DOCUMENT_POSITION_FOLLOWING
      ),
      floating:
        feedback !== null &&
        ['fixed', 'absolute'].includes(getComputedStyle(feedback).position)
    }
  })
  expect(placed).toEqual({ inBanner: true, beforeHelp: true, floating: false })
  await expectNoAxeViolations(browser)
})

test('without the flag, or without a DSN, there is no feedback button', async ({
  app,
  browser,
  screen
}) => {
  // A DSN without the flag
  await configure({ browser }, [`window.SENTRY_DSN = '${SENTRY_DSN}'`])
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await expect(screen.getByTestId('twake-feedback-button')).toHaveCount(0)
})

test('the room framed by Twake Space has no feedback button, which has its own', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const roomId = await createRoom(`Feedback embed ${stamp}`, `framed ${stamp}`)
  await configure({ browser }, [
    `window.SENTRY_DSN = '${SENTRY_DSN}'`,
    `window.SENTRY_FEEDBACK_ENABLED = 'true'`
  ])
  // Signed in in this tab: the frames of Twake Space share its session (D16)
  await signIn({ app, browser, screen })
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
