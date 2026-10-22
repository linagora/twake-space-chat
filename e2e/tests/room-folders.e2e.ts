// A folder of the room list (D237): a name, two chats ticked, then its chip
// shows those two rooms alone; delete takes the chip away.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a folder of two rooms has its chip, which filters the list (D237)', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const [first, second, other] = ['A', 'B', 'C'].map(
    letter => `Folder ${letter} ${stamp}`
  )
  await createRoom(first, 'one')
  await createRoom(second, 'two')
  await createRoom(other, 'three')
  await signIn(fixtures)
  const rowOf = (name: string) =>
    screen.getByTestId('room-row').filter({ hasText: name })
  await expect(rowOf(other)).toBeVisible({ timeout: 30_000 })

  // The icons of the header keep the size of those of the list (20 px)
  const widths = await fixtures.browser.evaluate(() =>
    ['nav-activity', 'create-room'].map(
      id =>
        document
          .querySelector(`[data-testid="${id}"] svg`)
          ?.getBoundingClientRect().width
    )
  )
  expect(widths).toEqual([20, 20])
  await screen.getByTestId('room-view-create').click()
  // The page takes the main view, the room list beside it (D325)
  await expect(screen.getByTestId('folder-page')).toBeVisible()
  await expect(screen.getByTestId('room-list')).toBeVisible()
  await screen.getByTestId('folder-name').fill(`Team ${stamp}`)
  // A search on top; every chat offered has a name
  await screen.getByTestId('folder-search').fill(first)
  await expect(screen.getByTestId('folder-room-option')).toHaveCount(1)
  await screen.getByTestId('folder-search').fill('')
  const names = await screen.getByTestId('folder-room-option').allTextContents()
  expect(names.filter(text => text.trim() === '')).toEqual([])
  for (const name of [first, second]) {
    await screen
      .getByTestId('folder-room-option')
      .filter({ hasText: name })
      .click()
  }
  await screen.getByTestId('folder-save').click()

  const chip = screen.getByTestId(`room-view-folder:Team ${stamp}`)
  await expect(chip).toBeVisible({ timeout: 30_000 })
  // The toast, and the new folder is already the view
  await expect(screen.getByText('Folder created')).toBeVisible()
  await expect(rowOf(first)).toBeVisible()
  await expect(rowOf(second)).toBeVisible()
  await expect(rowOf(other)).toHaveCount(0)

  // The chosen chip shows its « ⋮ » (the design of the folders): it opens
  // the menu, whose Delete asks first
  await chip.getByTestId('room-view-menu').click()
  await screen.getByTestId('folder-rename').click()
  // « Edit folder »: the page holds the name and the chats, two ticked
  await expect(screen.getByTestId('folder-page')).toBeVisible()
  await screen.getByTestId('folder-name').fill(`Squad ${stamp}`)
  await screen.getByTestId('folder-save').click()
  const renamed = screen.getByTestId(`room-view-folder:Squad ${stamp}`)
  await expect(renamed).toBeVisible({ timeout: 30_000 })
  await expect(chip).toHaveCount(0, { timeout: 30_000 })
  await renamed.click()
  await expect(rowOf(first)).toBeVisible()
  await renamed.getByTestId('room-view-menu').click()
  await screen.getByTestId('folder-delete').click()
  await screen.getByTestId('confirm').click()
  await expect(screen.getByText('Folder deleted')).toBeVisible()
  await expect(renamed).toHaveCount(0, { timeout: 30_000 })
  await expect(rowOf(other)).toBeVisible()
})
