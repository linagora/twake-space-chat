import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom, createRoomAlone } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('an unread badge is blue, on its row and on the bottom bar, never red', async ({
  app,
  browser,
  screen
}) => {
  const name = `Blue badge ${String(Date.now())}`
  await createRoom(name, 'Hello')
  await signIn({ app, browser, screen })
  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row.getByTestId('unread-badge')).toHaveText('1', {
    timeout: 30_000
  })
  await screen.getByTestId('nav-chat').hover()

  const colours = await browser.evaluate((roomName: string) => {
    const probe = document.createElement('span')
    document.body.append(probe)
    const resolve = (variable: string): string => {
      probe.style.backgroundColor = `var(${variable})`
      return getComputedStyle(probe).backgroundColor
    }
    const primary = resolve('--twake-palette-primary-main')
    const error = resolve('--twake-palette-error-main')
    probe.remove()
    const rows = [...document.querySelectorAll('[data-testid="room-row"]')]
    const badge = rows
      .find(r => r.textContent?.includes(roomName))
      ?.querySelector('[data-testid="unread-badge"]')
    const navBadge = document.querySelector(
      '[data-testid="nav-chat"] span[role="img"]'
    )
    return {
      primary,
      error,
      row: badge ? getComputedStyle(badge).backgroundColor : 'none',
      nav: navBadge ? getComputedStyle(navBadge).backgroundColor : 'none'
    }
  }, name)
  expect(colours.primary).not.toBe(colours.error)
  expect(colours.row).toBe(colours.primary)
  expect(colours.nav).toBe(colours.primary)
})

test('a read room marked unread shows a dot, no number, until it is opened', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Dot ${stamp}`
  const elsewhere = `Elsewhere ${stamp}`
  await createRoomAlone(name, 'Read me later')
  await createRoomAlone(elsewhere, 'Somewhere else')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, elsewhere)
  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row).toBeVisible({ timeout: 30_000 })
  await expect(row.getByTestId('unread-badge')).toHaveCount(0)
  await expect(row.getByTestId('unread-dot')).toHaveCount(0)

  await row.hover()
  await screen.getByRole('button', { name: `Options for ${name}` }).click()
  await screen.getByTestId('mark-unread').click()

  const dot = row.getByTestId('unread-dot')
  await screen.getByTestId('nav-chat').hover()
  await expect(dot).toBeVisible()
  await expect(dot).toHaveAttribute('role', 'img')
  await expect(dot).toHaveAttribute('aria-label', 'Marked as unread')
  await expect(dot).toHaveText('')
  await expect(row.getByTestId('unread-badge')).toHaveCount(0)
  await expect(row.getByTestId('room-time')).not.toBeVisible()

  await openRoom({ screen }, name)
  await expect(row.getByTestId('unread-dot')).toHaveCount(0, {
    timeout: 30_000
  })
  await expect(row.getByTestId('room-time')).toBeVisible()
})
