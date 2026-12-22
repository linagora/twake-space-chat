import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const MEMBERS = '**/_matrix/client/*/rooms/*/members*'

test('the Members tab says the members could not be loaded and recovers on « Retry »', async ({
  app,
  browser,
  screen
}) => {
  const name = `Members down ${String(Date.now())}`
  await createRoom(name, 'Who is here?')
  await browser.addInitScript(() => {
    Reflect.deleteProperty(window, 'SharedWorker')
  })
  await browser.route(MEMBERS, route => {
    if (route.request().method() === 'OPTIONS') {
      return route.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-headers': '*',
          'access-control-allow-methods': 'GET'
        }
      })
    }
    return route.fulfill({
      status: 503,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({ errcode: 'M_UNKNOWN', error: 'Overloaded' })
    })
  })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })

  const panel = screen.getByTestId('info-panel')
  await expect(panel.getByTestId('info-tab-members')).toHaveAttribute(
    'aria-selected',
    'true'
  )
  const retry = panel.getByRole('button', { name: 'Retry' })
  await expect(retry).toBeVisible({ timeout: 30_000 })
  await expect(panel.getByText(/could not be loaded/i)).toBeVisible()
  await expectNoAxeViolations(browser)

  await browser.unroute(MEMBERS)
  await retry.click()

  await expect(
    panel.getByTestId('member').filter({ hasText: '@bob:localhost' })
  ).toBeVisible({ timeout: 30_000 })
  await expect(retry).toHaveCount(0)
})
