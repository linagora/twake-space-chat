// A folder of the room list (D237): a name, two chats ticked, then its chip
// shows those two rooms alone; delete takes the chip away. Folders are made
// in Settings › Folders (Telegram, D348), which also takes kinds of chats.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { createRoom, resetAliceBuiltinFolders } from './rooms'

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
  // No round chip before « All » (D348): Settings › Folders makes them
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
  const chip = screen.getByRole('button', {
    name: `Team ${stamp}`,
    exact: true
  })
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
  const renamed = screen.getByRole('button', {
    name: `Squad ${stamp}`,
    exact: true
  })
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

test('a folder takes in a kind of chats, new ones too, and keeps out the excluded (D348)', async fixtures => {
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
  const chip = screen.getByRole('button', { name, exact: true })
  await chip.click()
  await expect(rowOf(kept)).toBeVisible({ timeout: 30_000 })
  await expect(rowOf(excluded)).toHaveCount(0)
  // A group made afterwards lands in it by itself
  await createRoom(later, 'three')
  await expect(rowOf(later)).toBeVisible({ timeout: 30_000 })

  // Its « ⋮ » edits this folder only, no « Edit folders » beside (D561);
  // Settings › Folders deletes it
  await chip.getByTestId('room-view-menu').click()
  await expect(screen.getByTestId('folder-rename')).toHaveText('Edit folder')
  await expect(screen.getByTestId('folder-settings')).toHaveCount(0)
  await fixtures.browser.keyboard.press('Escape')
  await fixtures.app.open('/settings/folders')
  const row = screen.getByTestId('folder-row').filter({ hasText: name })
  await row.getByTestId('folder-row-menu').click()
  await screen.getByTestId('folder-delete').click()
  await screen.getByTestId('confirm').click()
  await expect(row).toHaveCount(0, { timeout: 30_000 })
})

test('a built-in filter is a folder: moved, renamed, deleted, added back; All stays first (D354)', async fixtures => {
  const { screen } = fixtures
  await resetAliceBuiltinFolders()
  try {
    await signIn(fixtures)
    // The chips in their order, « All » first, the « ⋮ » of a chip aside
    const chips = () =>
      fixtures.browser.evaluate(() =>
        [
          ...document.querySelectorAll(
            '[data-testid="room-view"] > [data-testid^="room-view-"]'
          )
        ].map(chip => chip.getAttribute('data-testid'))
      )
    await expect(screen.getByTestId('room-view-unread')).toBeVisible({
      timeout: 30_000
    })
    expect((await chips()).slice(0, 6)).toEqual([
      'room-view-all',
      'room-view-unread',
      'room-view-broadcasts',
      'room-view-directs',
      'room-view-spaces',
      'room-view-favourites'
    ])

    await fixtures.app.open('/settings/folders')
    const rowOf = (name: RegExp) =>
      screen.getByTestId('folder-row').filter({ hasText: name })
    // « All » is no folder: not listed, never moved or deleted
    await expect(rowOf(/^All/)).toHaveCount(0)
    // Unread one place down
    await rowOf(/^Unread/)
      .getByTestId('folder-row-menu')
      .click()
    await expect(screen.getByTestId('folder-move-up')).toHaveCount(0)
    await screen.getByTestId('folder-move-down').click()
    await expect(screen.getByTestId('folder-row').nth(1)).toContainText(
      'Unread',
      { timeout: 30_000 }
    )
    // Favourites renamed: its rule is shown, not offered
    await rowOf(/^Favourites/)
      .getByTestId('folder-row-open')
      .click()
    await expect(screen.getByTestId('folder-rule')).toBeVisible()
    // A built-in folder is edited, not created (#697)
    await expect(
      screen.getByRole('heading', { name: 'Edit folder' })
    ).toBeVisible()
    await expect(screen.getByTestId('folder-save')).toHaveText('Save')
    await expect(screen.getByTestId('folder-types')).toHaveCount(0)
    await screen.getByTestId('folder-name').fill('Stars')
    await screen.getByTestId('folder-save').click()
    await expect(rowOf(/^Stars/)).toBeVisible({ timeout: 30_000 })
    // Spaces deleted: offered again under « Recommended »
    await rowOf(/^Spaces/)
      .getByTestId('folder-row-menu')
      .click()
    await screen.getByTestId('folder-delete').click()
    await screen.getByTestId('confirm').click()
    await expect(rowOf(/^Spaces/)).toHaveCount(0, { timeout: 30_000 })
    await expect(screen.getByTestId('folder-recommended-spaces')).toBeVisible()

    // The chips follow
    await fixtures.app.open('/')
    await expect(screen.getByTestId('room-view-favourites')).toHaveText(
      'Stars',
      { timeout: 30_000 }
    )
    await expect(screen.getByTestId('room-view-spaces')).toHaveCount(0)
    expect((await chips()).slice(0, 5)).toEqual([
      'room-view-all',
      'room-view-broadcasts',
      'room-view-unread',
      'room-view-directs',
      'room-view-favourites'
    ])

    // « Add » brings Spaces back, last
    await fixtures.app.open('/settings/folders')
    // On a phone its text ends before the button, never under it (D565)
    await fixtures.browser.setViewport({ width: 390, height: 844 })
    await expect(screen.getByTestId('folder-add-spaces')).toBeVisible()
    const gap = await fixtures.browser.evaluate(() => {
      const row = document.querySelector(
        '[data-testid="folder-recommended-spaces"]'
      )!
      return (
        row.querySelector('button')!.getBoundingClientRect().left -
        row.querySelector('.MuiListItemText-root')!.getBoundingClientRect()
          .right
      )
    })
    expect(gap).toBeGreaterThanOrEqual(0)
    await fixtures.browser.setViewport({ width: 1280, height: 720 })
    await screen.getByTestId('folder-add-spaces').click()
    await expect(rowOf(/^Spaces/)).toBeVisible({ timeout: 30_000 })
    await expect(screen.getByTestId('folder-recommended-spaces')).toHaveCount(0)
  } finally {
    await resetAliceBuiltinFolders()
  }
})

test('« New folder » has the compact buttons of the other creation flows, its chats in the same column (D407)', async fixtures => {
  const { screen } = fixtures
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await fixtures.app.open('/settings/folders')
  await screen.getByTestId('folder-new').click()
  await expect(screen.getByTestId('folder-page')).toBeVisible()
  const cancel = await screen.getByTestId('folder-cancel').boundingBox()
  const save = await screen.getByTestId('folder-save').boundingBox()
  const page = await screen.getByTestId('folder-page').boundingBox()
  // Compact (160 px), side by side, not stretched across the container
  expect(cancel?.width).toBe(160)
  expect(save?.width).toBe(160)
  expect((cancel?.x ?? 0) + (cancel?.width ?? 0)).toBeLessThan(save?.x ?? 0)
  expect((save?.width ?? 0) * 3).toBeLessThan(page?.width ?? 0)
  // The chats stay in the frame of the fields (680 px)
  const list = await screen.getByTestId('folder-rooms').boundingBox()
  expect(list?.width ?? 0).toBeLessThanOrEqual(680)
  await screen.getByTestId('folder-cancel').click()
  await expect(screen.getByTestId('folder-page')).toHaveCount(0)
})

test('a long folder name ends in « … », its colour dot whole', async fixtures => {
  const { screen, browser } = fixtures
  const stamp = String(Date.now())
  await createRoom(`Long ${stamp}`, 'one')
  await signIn(fixtures)
  await expect(
    screen.getByTestId('room-row').filter({ hasText: `Long ${stamp}` })
  ).toBeVisible({ timeout: 30_000 })
  await fixtures.app.open('/settings/folders')
  await screen.getByTestId('folder-new').click()
  const name = `khjdfshdfjhsdjfhsdjhfskdjhfjshdfjhsdjf ${stamp}`
  await screen.getByTestId('folder-name').fill(name)
  await screen.getByTestId('folder-type-group').check()
  await screen.getByTestId('folder-color-5').click()
  await screen.getByTestId('folder-save').click()
  await expect(
    screen.getByTestId('folder-row').filter({ hasText: name })
  ).toBeVisible({ timeout: 30_000 })

  await fixtures.app.open('/')
  const chip = screen.getByRole('button', { name, exact: true })
  await expect(chip).toBeVisible({ timeout: 30_000 })
  const box = await chip.boundingBox()
  expect(box!.width).toBeLessThanOrEqual(240)
  // Every folder chip has the same test id (no name in analytics): the one
  // of this folder is found by its text
  const dot = await browser.evaluate(folderName => {
    const icon = [
      ...document.querySelectorAll('[data-testid="room-view-folder"]')
    ]
      .find(chip => chip.textContent === folderName)
      ?.querySelector('.MuiChip-icon')
    const rect = icon?.getBoundingClientRect()
    return rect ? { width: rect.width, height: rect.height } : null
  }, name)
  expect(dot).toEqual({ width: 8, height: 8 })
})
