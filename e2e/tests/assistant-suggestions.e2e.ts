// The user turns the suggestions of the assistant off in the Settings
// (DECISION.md D139): ToM, answered here, turns them at the harness.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const TOM = 'http://127.0.0.1:3001'
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-allow-methods': 'GET, PUT'
}

test('a user turns the suggestions of the assistant off, then on', async fixtures => {
  const { screen, browser } = fixtures
  let enabled = true
  const sent: unknown[] = []
  await browser.route(`${TOM}/_twake/v1/bots/me/suggestions`, route => {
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
  await signIn(fixtures)
  await screen.getByTestId('open-settings').click()
  // The section shows once ToM has answered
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

test('the settings offer no switch where ToM makes no suggestions', async fixtures => {
  const { screen, browser } = fixtures
  await browser.route(`${TOM}/_twake/v1/bots/me/suggestions`, route =>
    route.fulfill({
      status: 404,
      headers: CORS,
      json: { errcode: 'M_NOT_FOUND' }
    })
  )
  await signIn(fixtures)
  await screen.getByTestId('open-settings').click()
  await expect(screen.getByTestId('open-account')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('open-assistant')).toHaveCount(0)
})
