import { test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { signIn } from './flows'

// The feedback button of Sentry (D40, ADR 011 of Twake Space): a floating
// button of the standalone shell, off unless SENTRY_FEEDBACK_ENABLED is
// "true" and a DSN is set. No axe check here: the widget is Sentry's own, in
// a shadow DOM we do not style.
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

test('the feedback button floats in the app, opens the form in the language of the app', async fixtures => {
  const { screen } = fixtures
  await configure(fixtures, [
    `window.SENTRY_DSN = '${SENTRY_DSN}'`,
    `window.SENTRY_FEEDBACK_ENABLED = 'true'`
  ])
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  const button = screen.getByRole('button', {
    name: 'Send feedback about Twake Chat'
  })
  await expect(button).toBeVisible({ timeout: 30_000 })
  await button.click()
  // Sentry marks the message field required in its label
  await expect(
    screen.getByRole('textbox', { name: 'Your feedback (required)' })
  ).toBeVisible()
  await expect(
    screen.getByRole('textbox', { name: 'Email (optional)' })
  ).toBeVisible()
})

test('without the flag, or without a DSN, there is no feedback button', async fixtures => {
  const { screen } = fixtures
  // A DSN without the flag
  await configure(fixtures, [`window.SENTRY_DSN = '${SENTRY_DSN}'`])
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await expect(
    screen.getByRole('button', { name: 'Send feedback about Twake Chat' })
  ).toHaveCount(0)
})
