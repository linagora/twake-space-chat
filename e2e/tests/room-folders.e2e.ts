// A folder of the room list (D237): a name, two chats ticked, then its chip
// shows those two rooms alone; delete takes the chip away. Folders are made
// in Settings › Folders (Telegram, Dxxx), which also takes kinds of chats.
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
  // No round chip before « All » (Dxxx): Settings › Folders makes them
  await expect(screen.getByTestId('room-view-create')).toHaveCount(0)
  await fixtures.app.open('/settings/folders')
  await screen.getByTestId('folder-new').click()
  await expect(screen.getByTestId('folder-page')).toBeVisible()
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
  // Back in the settings, the folder listed with its two chats
  await expect(
    screen.getByTestId('folder-row').filter({ hasText: `Team ${stamp}` })
  ).toContainText('2 chats', { timeout: 30_000 })

  await fixtures.app.open('/')
  const chip = screen.getByTestId(`room-view-folder:Team ${stamp}`)
  await expect(chip).toBeVisible({ timeout: 30_000 })
  await chip.click()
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

test('a folder takes in a kind of chats, new ones too, and keeps out the excluded (Dxxx)', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const [kept, excluded, later] = ['K', 'E', 'L'].map(
    letter => `Kind ${letter} ${stamp}`
  )
  await createRoom(kept, 'one')
  await createRoom(excluded, 'two')
  await signIn(fixtures)
  const rowOf = (name: string) =>
    screen.getByTestId('room-row').filter({ hasText: name })
  await expect(rowOf(excluded)).toBeVisible({ timeout: 30_000 })

  await fixtures.app.open('/settings/folders')
  await screen.getByTestId('folder-new').click()
  const name = `Groups ${stamp}`
  await screen.getByTestId('folder-name').fill(name)
  // Groups ticks every group; unticking one excludes it
  await screen.getByTestId('folder-type-group').check()
  const excludedOption = screen
    .getByTestId('folder-room-option')
    .filter({ hasText: excluded })
  await excludedOption.click()
  await expect(excludedOption).toContainText('Excluded')
  // A colour of the Drive palette, a radio each
  await screen.getByTestId('folder-color-5').click()
  await expect(screen.getByTestId('folder-color-5')).toHaveAttribute(
    'aria-checked',
    'true'
  )
  await screen.getByTestId('folder-save').click()
  await expect(
    screen.getByTestId('folder-row').filter({ hasText: name })
  ).toBeVisible({ timeout: 30_000 })

  await fixtures.app.open('/')
  const chip = screen.getByTestId(`room-view-folder:${name}`)
  await chip.click()
  await expect(rowOf(kept)).toBeVisible({ timeout: 30_000 })
  await expect(rowOf(excluded)).toHaveCount(0)
  // A group made afterwards lands in it by itself
  await createRoom(later, 'three')
  await expect(rowOf(later)).toBeVisible({ timeout: 30_000 })

  // The « ⋮ » of the chip leads to Settings › Folders, where it is deleted
  await chip.getByTestId('room-view-menu').click()
  await screen.getByTestId('folder-settings').click()
  const row = screen.getByTestId('folder-row').filter({ hasText: name })
  await row.getByTestId('folder-row-menu').click()
  await screen.getByTestId('folder-delete').click()
  await screen.getByTestId('confirm').click()
  await expect(row).toHaveCount(0, { timeout: 30_000 })
})
