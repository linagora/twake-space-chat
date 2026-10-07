// Private read receipts (DECISION.md D55): with the setting on, opening a
// room sends `m.read.private` and no `m.read`; the room still reads as read.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user sends private read receipts, then public ones again', async fixtures => {
  const { screen, browser } = fixtures
  const stamp = String(Date.now())
  const privateRoom = `Private ${stamp}`
  const publicRoom = `Public ${stamp}`
  await createRoom(privateRoom, 'for your eyes only')
  await createRoom(publicRoom, 'for everyone')
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  // The paths of the receipts the page sends
  await browser.evaluate(() => {
    const sent: string[] = []
    ;(window as unknown as { receipts: string[] }).receipts = sent
    const original = window.fetch.bind(window)
    window.fetch = (input, init) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof Request
            ? input.url
            : input.href
      const found = /\/receipt\/([^/]+)\//.exec(url)
      if (found?.[1]) sent.push(found[1])
      return original(input, init)
    }
  })
  const receiptTypes = (): Promise<string[]> =>
    browser.evaluate(
      () => (window as unknown as { receipts: string[] }).receipts
    )
  const toggle = async (): Promise<void> => {
    await screen.getByTestId('open-settings').click()
    await screen.getByTestId('open-security').click()
    await screen.getByTestId('toggle-private-receipts').click()
  }

  await toggle()
  await expect(screen.getByTestId('toggle-private-receipts')).toBeChecked()
  await screen.getByTestId('rail-discussions').click()
  await openRoom(fixtures, privateRoom)
  await expect.poll(receiptTypes).toContain('m.read.private')
  expect(await receiptTypes()).not.toContain('m.read')
  // Own private receipts count: the room is not unread any more
  await expect(
    screen
      .getByTestId('room-row')
      .filter({ has: screen.getByText(privateRoom, { exact: true }) })
      .getByTestId('unread-badge')
  ).toHaveCount(0)

  // Back to public receipts for the tests that follow
  await toggle()
  await expect(screen.getByTestId('toggle-private-receipts')).not.toBeChecked()
  await screen.getByTestId('rail-discussions').click()
  await openRoom(fixtures, publicRoom)
  await expect.poll(receiptTypes).toContain('m.read')
})
