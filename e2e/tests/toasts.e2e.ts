// The toasts of the app (D374, D488, D636): one at a time, at the bottom of
// the window; a second one waits until the first is gone, then shows; a
// toast without action goes after one duration (4 s).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('two toasts in a row: the second waits until the first is closed, then goes by itself', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const room = `Toast room ${stamp}`
  const folder = `Toast folder ${stamp}`
  await createRoom(room, `Hello ${stamp}`)
  await signIn(fixtures)

  // A folder of its own, to delete later from its chip
  await fixtures.app.open('/settings/folders')
  await screen.getByTestId('folder-new').click()
  await expect(screen.getByTestId('folder-page')).toBeVisible({
    timeout: 30_000
  })
  await screen.getByTestId('folder-name').fill(folder)
  await screen
    .getByTestId('folder-room-option')
    .filter({ hasText: room })
    .click()
  await screen.getByTestId('folder-save').click()
  await expect(
    screen.getByTestId('folder-row').filter({ hasText: folder })
  ).toBeVisible({ timeout: 30_000 })

  // First toast: « Chat deleted », which has Undo, so stays until closed
  await openRoom(fixtures, room)
  await screen.getByTestId('header-more').click()
  await screen.getByTestId('menu-delete-chat').click()
  await screen.getByTestId('confirm').click()
  const deleted = screen.getByRole('alert').filter({ hasText: 'Chat deleted' })
  await expect(deleted).toBeVisible({ timeout: 30_000 })

  // At the bottom of the window, where twake-mui puts it (D488)
  const box = await deleted.boundingBox()
  const height = await fixtures.browser.evaluate(() => window.innerHeight)
  expect((box?.y ?? 0) + (box?.height ?? 0) / 2).toBeGreaterThan(height / 2)

  // Second toast asked for while the first shows: « Folder deleted »
  const chip = screen.getByRole('button', { name: folder, exact: true })
  await expect(chip).toBeVisible({ timeout: 30_000 })
  await chip.click()
  await chip.getByTestId('room-view-menu').click()
  await screen.getByTestId('folder-delete').click()
  await screen.getByTestId('confirm').click()
  await expect(chip).toHaveCount(0, { timeout: 30_000 })

  // One toast on screen: the first one, the second one waits
  await expect(deleted).toBeVisible()
  await expect(screen.getByText('Folder deleted')).toHaveCount(0)
  await expect(screen.getByRole('alert')).toHaveCount(1)

  // The first closed, the second shows, then goes by itself
  await deleted.getByRole('button', { name: 'Close' }).click()
  await expect(deleted).toHaveCount(0)
  const folderDeleted = screen
    .getByRole('alert')
    .filter({ hasText: 'Folder deleted' })
  await expect(folderDeleted).toBeVisible({ timeout: 5000 })
  await expect(screen.getByRole('alert')).toHaveCount(1)
  await expect(folderDeleted).toHaveCount(0, { timeout: 8000 })
})
