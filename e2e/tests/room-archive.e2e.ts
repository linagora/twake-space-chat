// The archive of the rooms the user left (DECISION.md D76): a room left from
// the room list shows in the Settings, can be rejoined, then forgotten.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn, type Fixtures } from './flows'
import {
  alicePublicRoom,
  alicePublicRoomAlone,
  bobKicksAlice,
  bobRoomAliceJoined,
  createRoomAlone
} from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

// A dialog with an X: its title text starts where its content text starts
// (Clément, 2026-12-02: the title stood 8 px right of the content)
async function expectTitleAlignedWithContent(
  fixtures: Fixtures
): Promise<void> {
  await expect
    .poll(
      () =>
        fixtures.browser.evaluate(() => {
          const left = (root: Element | null | undefined): number => {
            const text = root?.ownerDocument
              .createTreeWalker(root, NodeFilter.SHOW_TEXT)
              .nextNode()
            if (!text) return Number.NaN
            const range = document.createRange()
            range.selectNodeContents(text)
            return range.getBoundingClientRect().left
          }
          // The dialog of the confirm button: a folded thread window is a dialog too
          const dialog = document
            .querySelector('[data-testid="confirm"]')
            ?.closest('[role="dialog"]')
          const title = dialog?.querySelector('h2')
          const content = dialog?.querySelector('.MuiDialogContent-root')
          return Math.abs(left(title) - left(content))
        }),
      { timeout: 5_000 }
    )
    .toBeLessThanOrEqual(0.5)
}

test('a left room is in the archive, is rejoined, left again, then forgotten', async ({
  app,
  browser,
  screen
}) => {
  const name = `Archive ${String(Date.now())}`
  await alicePublicRoom(name)
  await signIn({ app, browser, screen })
  const rowOf = screen.getByTestId('room-row').filter({ hasText: name })
  let titleChecked = false
  const leave = async (): Promise<void> => {
    await screen.getByRole('button', { name: `Options for ${name}` }).click()
    await screen.getByTestId('select-rooms').click()
    await screen.getByTestId('bulk-leave').click()
    if (!titleChecked)
      await expectTitleAlignedWithContent({ app, browser, screen })
    titleChecked = true
    await screen.getByTestId('confirm').click()
    await expect(rowOf).toHaveCount(0, { timeout: 30_000 })
  }
  const archived = screen.getByTestId('archived-room').filter({ hasText: name })
  const openArchive = async (): Promise<void> => {
    await screen.getByTestId('open-settings').click()
    await screen.getByTestId('open-archive').click()
  }

  await expect(rowOf).toBeVisible({ timeout: 30_000 })
  await leave()
  await openArchive()
  await expect(
    screen.getByText("Here are the chats you've left.")
  ).toBeVisible()
  await expect(archived).toBeVisible({ timeout: 30_000 })

  // Each archived room shows its picture, or its initials (Dxxx)
  expect(
    await browser.evaluate(() =>
      [...document.querySelectorAll('[data-testid="archived-room"]')].every(
        row => row.querySelector('.MuiAvatar-root') !== null
      )
    )
  ).toBe(true)

  // The button keeps its own height beside the icon, and never touches the next row
  expect(
    (await archived.getByTestId('archive-rejoin').boundingBox())?.height
  ).toBeLessThan(40)
  const rowBox = await archived.boundingBox()
  const rejoinBox = await archived.getByTestId('archive-rejoin').boundingBox()
  expect(
    rowBox && rejoinBox && rowBox.height - rejoinBox.height
  ).toBeGreaterThanOrEqual(12)

  // Forget is an icon named by its label
  await expect(archived.getByRole('button', { name: 'Forget' })).toBeVisible()
  await archived.getByTestId('archive-rejoin').click()
  await expect(screen.getByTestId('timeline')).toBeVisible({ timeout: 30_000 })
  await expect(rowOf).toBeVisible({ timeout: 30_000 })

  await leave()
  await openArchive()
  await expect(archived).toBeVisible({ timeout: 30_000 })
  await archived.getByTestId('archive-forget').click()
  // Removed for good: asked first
  await expect(screen.getByRole('dialog')).toContainText(
    'The chat will be removed from your archive.'
  )
  await screen
    .getByRole('dialog')
    .getByRole('button', { name: 'Close' })
    .click()
  await expect(archived).toBeVisible()
  await archived.getByTestId('archive-forget').click()
  await screen.getByTestId('confirm').click()
  await expect(archived).toHaveCount(0, { timeout: 30_000 })
  // The focus stays in the list, which says when it is empty
  await expect(screen.getByTestId('archive-list')).toBeFocused()
})

test('the leave dialog of a public room says it can be joined again, a private one asks for an invitation', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const open = `Open leave ${stamp}`
  const closed = `Closed leave ${stamp}`
  await alicePublicRoom(open)
  await createRoomAlone(closed, 'Hello')
  await signIn({ app, browser, screen })
  const leaveDialog = async (name: string): Promise<void> => {
    await screen
      .getByRole('button', { name: `Options for ${name}` })
      .click({ timeout: 30_000 })
    await screen.getByTestId('row-leave-room').click()
  }

  await leaveDialog(open)
  await expect(screen.getByRole('dialog')).toContainText(
    'You can join it again at any time',
    { timeout: 30_000 }
  )
  await screen
    .getByRole('dialog')
    .getByRole('button', { name: 'Close' })
    .click()

  await leaveDialog(closed)
  await expect(screen.getByRole('dialog')).toContainText(
    'You will need an invitation'
  )
  await screen.getByTestId('confirm').click()
  await expect(
    screen.getByTestId('room-row').filter({ hasText: closed })
  ).toHaveCount(0, { timeout: 30_000 })

  // A private room nobody is left in cannot be rejoined: it says why
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-archive').click()
  const archived = screen
    .getByTestId('archived-room')
    .filter({ hasText: closed })
  await expect(archived).toBeVisible({ timeout: 30_000 })
  await archived.getByTestId('archive-rejoin').click()
  await expect(screen.getByRole('alert')).toContainText(
    'You need a new invitation to come back to this room.',
    { timeout: 30_000 }
  )
})

test('the last member leaving a public room is warned nobody can join it again', async ({
  app,
  browser,
  screen
}) => {
  const name = `Last public ${String(Date.now())}`
  await alicePublicRoomAlone(name)
  await signIn({ app, browser, screen })
  // From the menu of its row
  await screen
    .getByRole('button', { name: `Options for ${name}` })
    .click({ timeout: 30_000 })
  await screen.getByTestId('row-leave-room').click()
  await expect(screen.getByRole('dialog')).toContainText(
    'You are the last member',
    { timeout: 30_000 }
  )
  await screen
    .getByRole('dialog')
    .getByRole('button', { name: 'Close' })
    .click()
  // From its info
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })
  await screen.getByTestId('leave-room').click()
  const dialog = screen.getByRole('dialog')
  await expect(dialog).toContainText('You are the last member', {
    timeout: 30_000
  })
  await expect(dialog).not.toContainText('join it again')
})

test('a room the owner removes the user from is in the archive', async ({
  app,
  browser,
  screen
}) => {
  const name = `Kicked ${String(Date.now())}`
  const roomId = await bobRoomAliceJoined(name)
  await signIn({ app, browser, screen })
  const rowOf = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(rowOf).toBeVisible({ timeout: 30_000 })

  await bobKicksAlice(roomId)
  await expect(rowOf).toHaveCount(0, { timeout: 30_000 })
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-archive').click()
  await expect(
    screen.getByTestId('archived-room').filter({ hasText: name })
  ).toBeVisible({ timeout: 30_000 })
})
