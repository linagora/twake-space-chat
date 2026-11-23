// Start-up under a slow server: every request the page waits for counts. A
// page loaded on the link of a room asks its first sliding sync (MSC4186: the
// POST to `…/sync` without `pos`) once: it used to be sent, cancelled and
// sent again for the room of the link.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { bobSays, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a page loaded on the link of a room shows it and asks its first sync once', async fixtures => {
  const { app, browser, screen } = fixtures
  const stamp = String(Date.now())
  const name = `Startup ${stamp}`
  const roomId = await createRoom(name, `Root ${stamp}`)
  // The page runs the client, as without a shared worker (D19): the routes
  // of the page do not see the requests of a shared worker
  await browser.addInitScript(() => {
    Reflect.deleteProperty(window, 'SharedWorker')
  })
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({
    timeout: 60_000
  })

  // Only the first sync of the load on the link can bring this message
  await bobSays(roomId, `Last ${stamp}`)
  // The syncs of the screens, from the load on the link on: the room index
  // (D503) is another connection, named by its `conn_id`
  const syncs = { first: 0, afterFirst: 0 }
  let isLoadingLink = false
  await browser.route('**/org.matrix.simplified_msc3575/sync**', route => {
    const { method, postData, url } = route.request
    const isOfScreens =
      isLoadingLink &&
      method === 'POST' &&
      !(postData ?? '').includes('conn_id')
    if (isOfScreens && !new URL(url).searchParams.has('pos')) syncs.first += 1
    else if (isOfScreens && syncs.first > 0) syncs.afterFirst += 1
    return route.continue()
  })
  isLoadingLink = true
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)

  await expect(
    screen.getByTestId('message').filter({ hasText: `Last ${stamp}` })
  ).toBeVisible({ timeout: 60_000 })
  await expect(
    screen
      .getByTestId('room-row')
      .filter({ has: screen.getByText(name, { exact: true }) })
  ).toBeVisible({ timeout: 30_000 })

  // The next request carries the `pos` of the answer: the first one was
  // answered, so one cancelled and sent again would count twice
  await expect
    .poll(() => syncs.afterFirst, { timeout: 60_000 })
    .toBeGreaterThan(0)
  expect(syncs.first).toBe(1)
})
