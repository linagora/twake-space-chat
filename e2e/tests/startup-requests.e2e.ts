import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { bobSays, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a page loaded on the link of a room shows it and asks its first sync once', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Startup ${stamp}`
  const roomId = await createRoom(name, `Root ${stamp}`)
  await browser.addInitScript(() => {
    Reflect.deleteProperty(window, 'SharedWorker')
  })
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({
    timeout: 60_000
  })

  await bobSays(roomId, `Last ${stamp}`)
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

  await expect
    .poll(() => syncs.afterFirst, { timeout: 60_000 })
    .toBeGreaterThan(0)
  expect(syncs.first).toBe(1)
})
