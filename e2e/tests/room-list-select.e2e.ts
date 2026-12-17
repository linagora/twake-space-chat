// Multiple selection in the room list (docs/implementation-plan.md phase 11,
// ORG-15): tick rooms, then mark them read or leave them in one go.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('two rooms are selected, marked as read, then one is left', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const first = `Select A ${stamp}`
  const second = `Select B ${stamp}`
  await createRoom(first, 'Unread in A')
  await createRoom(second, 'Unread in B')
  await signIn({ app, browser, screen })
  const rowOf = (name: string) =>
    screen.getByTestId('room-row').filter({ hasText: name })
  await expect(rowOf(first)).toBeVisible({ timeout: 30_000 })
  await expect(rowOf(second)).toBeVisible()
  await expect(rowOf(first).getByTestId('unread-badge')).toBeVisible()
  await expect(rowOf(second).getByTestId('unread-badge')).toBeVisible()

  // The menu of a row starts the mode; a press on another row ticks it
  await screen.getByRole('button', { name: `Options for ${first}` }).click()
  await screen.getByTestId('select-rooms').click()
  await expect(screen.getByTestId('room-selection-count')).toHaveText(
    '1 selected'
  )
  await rowOf(second).click()
  await expect(screen.getByTestId('room-selection-count')).toHaveText(
    '2 selected'
  )
  await expect(rowOf(first)).toHaveAttribute('aria-checked', 'true')
  await expect(rowOf(second)).toHaveAttribute('aria-checked', 'true')
  // A square at the end of the row, after the name (Figma « Unselect »)
  const check = await rowOf(first).getByTestId('room-row-check').boundingBox()
  const title = await rowOf(first).getByTestId('room-name').boundingBox()
  expect(check && title && check.x > title.x + title.width).toBe(true)
  // The mode with its checkboxes and bar holds AA too
  await expectNoAxeViolations(browser)

  await screen.getByTestId('bulk-mark-read').click()
  await expect(screen.getByTestId('room-selection-bar')).toHaveCount(0)
  await expect(rowOf(first).getByTestId('unread-badge')).toHaveCount(0, {
    timeout: 30_000
  })
  await expect(rowOf(second).getByTestId('unread-badge')).toHaveCount(0)

  // Escape leaves the mode without doing anything
  await screen.getByRole('button', { name: `Options for ${first}` }).click()
  await screen.getByTestId('select-rooms').click()
  await expect(screen.getByTestId('room-selection-bar')).toBeVisible()
  await browser.keyboard.press('Escape')
  await expect(screen.getByTestId('room-selection-bar')).toHaveCount(0)

  // Leave one of them, after one confirmation
  await screen.getByRole('button', { name: `Options for ${first}` }).click()
  await screen.getByTestId('select-rooms').click()
  await screen.getByTestId('bulk-leave').click()
  await screen.getByTestId('confirm').click()
  await expect(rowOf(first)).toHaveCount(0, { timeout: 30_000 })
  await expect(rowOf(second)).toBeVisible()
})

test('the row menu mutes and pins, the cross closes the selection', async ({
  app,
  browser,
  screen
}) => {
  const name = `Menu ${Date.now()}`
  await createRoom(name, 'Hello')
  await signIn({ app, browser, screen })
  const row = screen.getByTestId('room-row').filter({ hasText: name })
  const open = () =>
    screen.getByRole('button', { name: `Options for ${name}` }).click()

  await open()
  await screen.getByTestId('toggle-mute').click()
  await expect(row.getByTestId('room-muted')).toBeVisible({ timeout: 30_000 })
  await open()
  await expect(screen.getByTestId('toggle-mute')).toHaveText('Unmute')
  await screen.getByTestId('toggle-mute').click()
  await expect(row.getByTestId('room-muted')).toHaveCount(0, {
    timeout: 30_000
  })

  await open()
  await expect(screen.getByTestId('toggle-favourite')).toHaveText('Pin')
  await screen.getByTestId('toggle-favourite').click()
  await expect(row.getByTestId('room-pinned')).toBeVisible({ timeout: 30_000 })
  await open()
  await expect(screen.getByTestId('toggle-favourite')).toHaveText('Unpin')
  // Leave: icon and label in the error colour
  const colours = await browser.evaluate(() => {
    const item = document.querySelector('[data-testid="row-leave-room"]')
    const icon = item?.querySelector('svg')
    return [item, icon].map((el, i) =>
      el ? (i ? getComputedStyle(el).fill : getComputedStyle(el).color) : ''
    )
  })
  expect(colours[0]).not.toBe('')
  expect(colours[1]).toBe(colours[0])
  await screen.getByTestId('select-rooms').click()

  // The cross ends the mode; Leave waits for a room to be ticked
  await expect(screen.getByTestId('bulk-leave')).toBeEnabled()
  await screen.getByTestId('bulk-done').click()
  await expect(screen.getByTestId('room-selection-bar')).toHaveCount(0)
})

test('the bar offers Unmute once every ticked room is muted, Mute otherwise', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const first = `Mute A ${stamp}`
  const second = `Mute B ${stamp}`
  await createRoom(first, 'A')
  await createRoom(second, 'B')
  await signIn({ app, browser, screen })
  const rowOf = (name: string) =>
    screen.getByTestId('room-row').filter({ hasText: name })
  await expect(rowOf(first)).toBeVisible({ timeout: 30_000 })
  await expect(rowOf(second)).toBeVisible()

  const select = async (names: string[]): Promise<void> => {
    await screen
      .getByRole('button', { name: `Options for ${names[0]}` })
      .click()
    await screen.getByTestId('select-rooms').click()
    for (const name of names.slice(1)) await rowOf(name).click()
  }
  // None muted: Mute, and it mutes them
  await select([first, second])
  await expect(screen.getByTestId('bulk-mute')).toHaveText('Mute')
  await screen.getByTestId('bulk-mute').click()
  await expect(screen.getByTestId('room-selection-bar')).toHaveCount(0)

  // Both muted: Unmute
  await select([first, second])
  await expect(screen.getByTestId('bulk-mute')).toHaveText('Unmute', {
    timeout: 15_000
  })
  await screen.getByTestId('bulk-done').click()

  // Unmute one: the pair is mixed, so Mute
  await screen.getByRole('button', { name: `Options for ${first}` }).click()
  await screen.getByTestId('toggle-mute').click()
  await select([first, second])
  await expect(screen.getByTestId('bulk-mute')).toHaveText('Mute', {
    timeout: 15_000
  })
})
