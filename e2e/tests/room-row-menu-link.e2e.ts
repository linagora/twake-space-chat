import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import {
  bobSpaceAliceJoined,
  createDirectRoom,
  createRoom,
  createSpaceWithChannel
} from './rooms'

// Need of 2026-11-28 (Clément): the menu of a row of the room list (a right
// click, D231) copies the share link of a group or a space; on a space the
// user may add a room to it also creates a group in that space. A direct
// message gets neither.

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the menu of a group row copies its link', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const group = `Linked ${stamp}`
  await createRoom(group, `Words ${stamp}`)
  await signIn(fixtures)
  const row = screen.getByTestId('room-row').filter({ hasText: group })
  await expect(row).toBeVisible({ timeout: 30_000 })

  await row.click({ button: 'right' })
  await screen.getByRole('menuitem', { name: 'Copy link' }).click()

  // Copied, or told so where the browser refuses the clipboard
  await expect(
    screen.getByText(/Link copied|The browser refused to copy the link/)
  ).toBeVisible()
  await expect(screen.getByRole('menu')).toHaveCount(0)
})

test('the menu of a space row copies its link and creates a group in it', async fixtures => {
  const { screen, browser } = fixtures
  const stamp = String(Date.now())
  const space = `Hub ${stamp}`
  const { spaceId } = await createSpaceWithChannel(space, `Spoke ${stamp}`)
  await signIn(fixtures)
  const row = screen.getByTestId('room-row').filter({ hasText: space })
  await expect(row).toBeVisible({ timeout: 30_000 })
  // Her rights on the space are known once its « + » shows
  await expect(
    screen.getByRole('button', { name: `Add to ${space}` })
  ).toBeVisible()

  await row.click({ button: 'right' })
  await expect(
    screen.getByRole('menuitem', { name: 'Copy link' })
  ).toBeVisible()
  await screen
    .getByRole('menuitem', { name: `Create a group in ${space}` })
    .click()

  await expect.poll(() => browser.url()).toContain('/new/group')
  expect(decodeURIComponent(await browser.url())).toContain(`parent=${spaceId}`)
})

test('a space the user may not add to offers no group in it, a direct message no link', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const foreign = `Not mine ${stamp}`
  await bobSpaceAliceJoined(foreign)
  await createDirectRoom(`Just us ${stamp}`)
  await signIn(fixtures)
  const spaceRow = screen.getByTestId('room-row').filter({ hasText: foreign })
  await expect(spaceRow).toBeVisible({ timeout: 30_000 })

  await spaceRow.click({ button: 'right' })
  await expect(
    screen.getByRole('menuitem', { name: 'Copy link' })
  ).toBeVisible()
  await expect(
    screen.getByRole('menuitem', { name: `Create a group in ${foreign}` })
  ).toHaveCount(0)
  await fixtures.browser.keyboard.press('Escape')

  const directRow = screen
    .getByTestId('room-row')
    .filter({ hasText: `Just us ${stamp}` })
  await directRow.click({ button: 'right' })
  await expect(screen.getByTestId('row-delete-chat')).toBeVisible()
  await expect(screen.getByRole('menuitem', { name: 'Copy link' })).toHaveCount(
    0
  )
  await expect(
    screen.getByRole('menuitem', { name: /Create a group/ })
  ).toHaveCount(0)
  await fixtures.browser.keyboard.press('Escape')
})
