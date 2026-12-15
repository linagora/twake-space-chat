// The user turns the suggestions of the assistant off in the Settings
// (DECISION.md D139): the harness, answered here as the side service relays
// it, holds the switch.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { myAssistant, SIDE_SERVICE_CORS as CORS } from './sideService'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user turns the suggestions of the assistant off, then on', async ({
  app,
  browser,
  screen
}) => {
  let enabled = true
  const sent: unknown[] = []
  await browser.route(myAssistant('/suggestions'), route => {
    const { method } = route.request
    if (method === 'PUT') {
      const body = JSON.parse(route.request.postData ?? '{}') as {
        enabled: boolean
      }
      sent.push(body)
      enabled = body.enabled
    } else if (method !== 'GET') {
      return route.fulfill({ status: 204, headers: CORS })
    }
    return route.fulfill({ status: 200, headers: CORS, json: { enabled } })
  })
  await signIn({ app, browser, screen })
  await screen.getByTestId('open-settings').click()
  // The section shows once the harness has answered
  await expect(screen.getByTestId('open-assistant')).toBeVisible({
    timeout: 30_000
  })
  await screen.getByTestId('open-assistant').click()
  const toggle = screen.getByTestId('toggle-suggestions')
  await expect(toggle).toBeChecked({ timeout: 30_000 })

  await toggle.click()
  await expect(toggle).not.toBeChecked()
  await expect.poll(() => sent).toEqual([{ enabled: false }])

  await toggle.click()
  await expect(toggle).toBeChecked()
  await expect.poll(() => sent).toEqual([{ enabled: false }, { enabled: true }])
})

test('the settings offer no switch where the harness cannot answer', async ({
  app,
  browser,
  screen
}) => {
  await browser.route(myAssistant('/suggestions'), route =>
    route.fulfill({
      status: 502,
      headers: CORS,
      json: { errcode: 'M_UNKNOWN', error: 'The assistants failed' }
    })
  )
  await signIn({ app, browser, screen })
  await screen.getByTestId('open-settings').click()
  // The list is up: the block of the user, Profile no longer a row of it
  await expect(screen.getByTestId('open-notifications')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('open-assistant')).toHaveCount(0)
})
