import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const WELL_KNOWN = 'http://127.0.0.1:8008/.well-known/matrix/client'

/** The well-known names this support contact (or none), whatever the stack says. */
async function nameSupport(
  { browser }: Parameters<Parameters<typeof test>[1]>[0],
  supportContact: string | null
): Promise<void> {
  const wellKnown = (await (await fetch(WELL_KNOWN)).json()) as Record<
    string,
    Record<string, unknown>
  >
  const { support_contact: _stack, ...app } = wellKnown['app.twake.chat'] ?? {}
  await browser.route(WELL_KNOWN, route =>
    route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      json: {
        ...wellKnown,
        'app.twake.chat': supportContact
          ? { ...app, support_contact: supportContact }
          : app
      }
    })
  )
}

test('a user contacts the support named by the well-known, from About', async fixtures => {
  const { screen } = fixtures
  await nameSupport(fixtures, '@bob:localhost')
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  // Nothing is made at sign-in: the room comes on the click
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-about').click()
  await screen.getByTestId('contact-support').click()

  await expect(screen.getByTestId('composer-input')).toBeVisible({
    timeout: 30_000
  })
})

test('About has no « Contact support » when the well-known names none', async fixtures => {
  const { screen } = fixtures
  await nameSupport(fixtures, null)
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-about').click()

  await expect(screen.getByTestId('app-version')).toBeVisible()
  await expect(screen.getByTestId('contact-support')).toHaveCount(0)
})
