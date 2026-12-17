import { test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom, createRoomAlone } from './rooms'

// Every item of a menu, and every option of a select field, has its icon (D154, D155)
const itemsWithoutIcon = (): string[] =>
  [...document.querySelectorAll('[role^="menuitem"]')]
    .filter(item => item.querySelector('svg') === null)
    .map(item => item.textContent ?? '')

test('every item of the account and room row menus has an icon', async ({
  app,
  browser,
  screen
}) => {
  const name = `Icons ${String(Date.now())}`
  await createRoom(name, 'menus with icons')
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('app-bar-account').click()
  await expect(screen.getByTestId('account-sign-out')).toBeVisible()
  expect(await browser.evaluate(itemsWithoutIcon)).toEqual([])
  await browser.keyboard.press('Escape')

  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await row.hover()
  await screen.getByRole('button', { name: `Options for ${name}` }).click()
  await expect(screen.getByTestId('row-leave-room')).toBeVisible()
  expect(await browser.evaluate(itemsWithoutIcon)).toEqual([])
  await expectNoAxeViolations(browser)
})

test('every option of a select field has an icon, its field one line high', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()

  const field = screen.getByRole('combobox', { name: 'Language' })
  await expect(field).toBeVisible()
  // The choice shows its icon beside its label, the field at the height of
  // a text field of MUI (56 px)
  const layout = await browser.evaluate(() => {
    const choice = document.querySelector<HTMLElement>(
      '[role="combobox"].MuiSelect-select'
    )
    const icon = choice?.querySelector('svg')
    if (!choice?.lastChild || !icon) return null
    const label = document.createRange()
    label.selectNodeContents(choice.lastChild)
    const iconBox = icon.getBoundingClientRect()
    const labelBox = label.getBoundingClientRect()
    return {
      height: choice.getBoundingClientRect().height,
      sameLine:
        iconBox.top >= labelBox.top - 2 && iconBox.bottom <= labelBox.bottom + 2
    }
  })
  expect(layout).toEqual({ height: 56, sameLine: true })
  await field.click()
  await expect(screen.getByRole('option', { name: 'Français' })).toBeVisible()
  expect(
    await browser.evaluate(() =>
      [...document.querySelectorAll('[role="option"]')]
        .filter(item => item.querySelector('svg') === null)
        .map(item => item.textContent ?? '')
    )
  ).toEqual([])
  await expectNoAxeViolations(browser)
})

test('the menu of a message has four sections, « Delete » in red, last (D163, D183)', async ({
  app,
  browser,
  screen
}) => {
  const name = `Sections ${String(Date.now())}`
  await createRoomAlone(name, 'mine to delete')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const message = screen.getByTestId('message').filter({
    hasText: 'mine to delete'
  })
  await expect(message).toBeVisible({ timeout: 30_000 })
  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await expect(screen.getByTestId('message-delete')).toBeVisible()

  // Chat actions first, what takes the message away last (design review V3)
  const order = await browser.evaluate(() =>
    [
      ...document.querySelectorAll(
        '.MuiPopover-paper [role="menuitem"], .MuiPopover-paper [role="separator"]'
      )
    ].map(item => item.getAttribute('data-testid') ?? 'line')
  )
  expect(order.filter(each => each === 'line')).toHaveLength(3)
  const first = order.slice(0, order.indexOf('line'))
  expect(first.slice(0, 2)).toEqual(['message-reply', 'message-copy'])
  expect(first.at(-1)).toBe('message-select')
  expect(order.at(-1)).toBe('message-delete')
  const colours = await browser.evaluate(() => {
    const colour = (id: string): string =>
      getComputedStyle(
        document.querySelector(`[data-testid="${id}"]`) ?? document.body
      ).color
    return { remove: colour('message-delete'), edit: colour('message-edit') }
  })
  expect(colours.remove).not.toBe(colours.edit)
  // The icon of Delete is drawn in the error colour too (design review V3)
  const icon = await browser.evaluate(() => {
    const item = document.querySelector('[data-testid="message-delete"]')
    const svg = item?.querySelector('svg')
    const path = svg?.querySelector('path')
    if (!item || !svg || !path) return null
    return {
      text: getComputedStyle(item).color,
      color: getComputedStyle(svg).color,
      fill: getComputedStyle(svg).fill,
      pathFill: getComputedStyle(path).fill
    }
  })
  expect(icon).not.toBeNull()
  expect(icon?.color).toBe(icon?.text)
  expect(icon?.fill).toBe(icon?.text)
  expect(icon?.pathFill).toBe(icon?.text)
  expect(icon?.text).not.toBe(colours.edit)
  await expectNoAxeViolations(browser)
})
