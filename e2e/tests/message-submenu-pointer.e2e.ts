// A submenu of the message menu (« N Seen › readers », « Translate ›
// languages ») follows the pointer (Bob, 2026-11-09: it stayed open when the
// pointer moved on to another item). Another item closes it, going into it
// keeps it, leaving both closes it, and a menu opened again starts closed.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobReadsAll, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the readers of « Seen » follow the pointer in the message menu', async ({
  app,
  browser,
  screen
}) => {
  const name = `Submenu ${String(Date.now())}`
  const roomId = await createRoom(name, 'say something')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await screen.getByTestId('composer-input').fill('read me please')
  await browser.keyboard.press('Enter')
  const mine = screen.getByTestId('message').filter({
    hasText: 'read me please'
  })
  await expect(mine).toBeVisible()

  await bobReadsAll(roomId)
  const openMenu = async (): Promise<void> => {
    await mine.getByTestId('message-hover').hover()
    await mine.getByTestId('message-more').click()
  }
  const seen = screen.getByTestId('message-seen')
  await expect
    .poll(async () => {
      await openMenu()
      if (await seen.isVisible()) return true
      await browser.keyboard.press('Escape')
      return false
    })
    .toBe(true)
  const readers = screen.getByTestId('message-seen-row')

  // Resting on « Seen » opens its readers
  await seen.hover()
  await expect(readers.first()).toBeVisible()

  // Another item of the menu closes them
  await screen.getByTestId('message-copy').hover()
  await expect(readers).toHaveCount(0)

  // From « Seen » into its readers: they stay
  await seen.hover()
  await expect(readers.first()).toBeVisible()
  await readers.first().hover()
  await new Promise(resolve => setTimeout(resolve, 1_000))
  await expect(readers.first()).toBeVisible()

  // Away from both: they close, the menu stays
  await browser.mouse.move(0, 0)
  await expect(readers).toHaveCount(0)
  await expect(seen).toBeVisible()

  // A menu opened again starts without the readers
  await seen.hover()
  await expect(readers.first()).toBeVisible()
  // A click beside the menu closes it, its readers open
  await browser.mouse.click(0, 0)
  await expect(seen).toHaveCount(0)
  await openMenu()
  await expect(seen).toBeVisible()
  await expect(readers).toHaveCount(0)
})
