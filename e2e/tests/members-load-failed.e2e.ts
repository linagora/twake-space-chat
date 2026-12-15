// Issue #1361 (twake-frontperf, 2026-11-20): while `/members` failed or hung,
// the Members tab of the room info drew an empty list (or only the members
// known from the timeline), with no error and no way to try again, until a
// reload. The tab now says the members could not be loaded, offers
// « Retry », and lists them once the server answers again.
//
// The stack never fails `/members`: it is answered here as an overloaded
// server does (503), then let through.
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
  // The page runs the client, as without a shared worker: the routes of the
  // page do not see the requests of a shared worker
  await browser.addInitScript(() => {
    Reflect.deleteProperty(window, 'SharedWorker')
  })
  // From the start: the members of the room may be asked before its info opens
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

  // The server answers again
  await browser.unroute(MEMBERS)
  await retry.click()

  await expect(
    panel.getByTestId('member').filter({ hasText: '@bob:localhost' })
  ).toBeVisible({ timeout: 30_000 })
  await expect(retry).toHaveCount(0)
})
