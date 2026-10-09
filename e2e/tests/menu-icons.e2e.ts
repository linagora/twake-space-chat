import { test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { createRoom } from './rooms'

// Every item of a menu has its icon (D154)
const itemsWithoutIcon = (): string[] =>
  [...document.querySelectorAll('[role^="menuitem"]')]
    .filter(item => item.querySelector('svg') === null)
    .map(item => item.textContent ?? '')

test('every item of the account and room row menus has an icon', async fixtures => {
  const { browser, screen } = fixtures
  const name = `Icons ${String(Date.now())}`
  await createRoom(name, 'menus with icons')
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('app-bar-account').click()
  await expect(screen.getByTestId('account-sign-out')).toBeVisible()
  expect(await browser.evaluate(itemsWithoutIcon)).toEqual([])
  await browser.keyboard.press('Escape')

  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await row.hover()
  await screen.getByRole('button', { name: `Options of ${name}` }).click()
  await expect(screen.getByTestId('row-leave-room')).toBeVisible()
  expect(await browser.evaluate(itemsWithoutIcon)).toEqual([])
  await expectNoAxeViolations(browser)
})
