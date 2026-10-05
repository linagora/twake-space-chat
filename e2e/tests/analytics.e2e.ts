import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

// A PostHog that answers nothing: only who calls it matters here
const POSTHOG_HOST = 'http://127.0.0.1:9'

test('nothing is measured before the user says yes, and the choice holds', async fixtures => {
  const { browser, screen } = fixtures
  const sent: string[] = []
  await browser.route('**/.env.js', route =>
    route.fulfill({
      status: 200,
      contentType: 'text/javascript',
      body: [
        "window.HOMESERVER_URL = 'http://127.0.0.1:8008'",
        "window.POSTHOG_KEY = 'phc_e2e'",
        `window.POSTHOG_HOST = '${POSTHOG_HOST}'`
      ].join('\n')
    })
  )
  await browser.route(`${POSTHOG_HOST}/**`, async route => {
    sent.push(route.request.url)
    await (route.request.url.endsWith('.js')
      ? route.fulfill({ status: 200, contentType: 'text/javascript', body: '' })
      : route.fulfill({ status: 200, json: {} }))
  })

  await signIn(fixtures)
  await expect(screen.getByTestId('consent-bar')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('room-list')).toBeVisible()
  expect(sent).toEqual([])
  expect(
    await browser.evaluate(() =>
      Object.keys(localStorage).some(key => key.startsWith('__ph_'))
    )
  ).toBe(false)

  await screen.getByTestId('analytics-accept').click()
  await expect(screen.getByTestId('consent-bar')).toHaveCount(0)
  // posthog-js starts only now (its consent key appears). It then drops the
  // events of a headless browser (its bot filter), so none reach the route
  await expect
    .poll(() =>
      browser.evaluate(() =>
        Object.keys(localStorage).some(key => key.startsWith('__ph_'))
      )
    )
    .toBe(true)

  // Tracked screen actions keep working once measured
  // (the demo rooms may sit past the first window of the list)
  await screen.getByPlaceholder('Search a conversation').fill('no-such-room')
  await expect(screen.getByTestId('room-row')).toHaveCount(0)

  // The settings take the yes back
  await screen.getByTestId('open-settings').click()
  const toggle = screen.getByTestId('toggle-analytics')
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  await toggle.click()
  await screen.getByTestId('open-settings').click()
  await expect(screen.getByTestId('toggle-analytics')).toHaveAttribute(
    'aria-checked',
    'false'
  )
})
