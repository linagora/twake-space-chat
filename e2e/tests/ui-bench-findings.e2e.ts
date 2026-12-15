// Three findings of the UI bench of 2026-11-16, on the real app: the label of
// « In the space » over its value (« Dans l'Aucun space »), a contact shown
// twice in the people of a new group, and the label « Rechercher » of the
// group info broken in two at 360 px. Written for the nightly run.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn } from './flows'
import { createDirectRoom, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a person met in a direct chat shows once in the people of a new group', async ({
  app,
  browser,
  screen
}) => {
  await createDirectRoom(`Hi ${String(Date.now())}`)
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('create-room').click()
  await screen.getByTestId('create-group').click()
  await expect(screen.getByTestId('create-group-people')).toBeVisible()
  const bob = screen
    .getByTestId('create-people-option')
    .filter({ hasText: '@bob' })
  await expect(bob.first()).toBeVisible({ timeout: 30_000 })

  // « People you talk to » and « B » do not both hold him
  await expect(bob).toHaveCount(1)
})

test('the label of « In the space » sits above its value, never over it', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('create-room').click()
  await screen.getByTestId('create-group').click()
  await screen.getByTestId('create-people-option').first().click()
  await screen.getByTestId('create-group-next').click()
  const field = screen.getByTestId('create-parent-select')
  await expect(field).toBeVisible({ timeout: 30_000 })
  await expect(field).toContainText('No space')

  const overlap = await browser.evaluate(() => {
    const select = document.querySelector(
      '[data-testid="create-parent-select"]'
    )
    const labelId = select?.getAttribute('aria-labelledby')?.split(' ')[0]
    const label = labelId ? document.getElementById(labelId) : null
    const value = select?.firstElementChild
    if (!label || !value) return null
    const a = label.getBoundingClientRect()
    const b = value.getBoundingClientRect()
    return (
      a.left < b.right &&
      b.left < a.right &&
      a.top < b.bottom &&
      b.top < a.bottom
    )
  })
  expect(overlap).toBe(false)
})

test('closed on « No space », the field starts its text at its own left padding, no empty logo slot before it', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('create-room').click()
  await screen.getByTestId('create-group').click()
  await screen.getByTestId('create-group-next').click()
  const field = screen.getByTestId('create-parent-select')
  await expect(field).toContainText('No space', { timeout: 30_000 })

  // The slot of the logo (28 px + 12 px) once pushed the text 40 px right
  const shift = await browser.evaluate(() => {
    const select = document.querySelector(
      '[data-testid="create-parent-select"]'
    )
    if (!select) return null
    const walker = document.createTreeWalker(select, NodeFilter.SHOW_TEXT)
    let node = walker.nextNode()
    while (node && !node.textContent?.trim()) node = walker.nextNode()
    if (!node) return null
    const range = document.createRange()
    range.selectNodeContents(node)
    const box = select.getBoundingClientRect()
    const style = getComputedStyle(select)
    const contentLeft =
      box.left +
      parseFloat(style.borderLeftWidth) +
      parseFloat(style.paddingLeft)
    return range.getBoundingClientRect().left - contentLeft
  })
  expect(shift).not.toBeNull()
  expect(Math.abs(shift ?? 99)).toBeLessThanOrEqual(2)
})

test('the tiles of the group info keep each label on one line at 360 px', async ({
  app,
  browser,
  screen
}) => {
  const name = `Tiles ${String(Date.now())}`
  await createRoom(name, 'Hello')
  await signIn({ app, browser, screen })
  await browser.setViewport({ width: 360, height: 800 })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })
  const panel = screen.getByTestId('info-panel')
  await expect(panel.getByText('Search', { exact: true })).toBeVisible({
    timeout: 30_000
  })

  const labels = await browser.evaluate(() =>
    ['Message', 'Video', 'Search', 'More'].map(text => {
      const panel = document.querySelector('[data-testid="info-panel"]')
      const label = [...(panel?.querySelectorAll('button span') ?? [])].find(
        element => element.textContent === text
      )
      if (!label) return { text, lines: 0, hyphens: '' }
      const style = getComputedStyle(label)
      const rect = label.getBoundingClientRect()
      return {
        text,
        lines: Math.round(rect.height / parseFloat(style.lineHeight)),
        hyphens: style.hyphens
      }
    })
  )
  for (const label of labels) {
    expect(label.lines).toBe(1)
    expect(label.hyphens).not.toBe('auto')
  }
})
