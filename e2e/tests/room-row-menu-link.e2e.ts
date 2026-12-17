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
// user may add a room to it also creates a group in that space, by « New
// group » (one short line: the space is the context of the menu, after a
// ui-auditor run saw « Create a group in <space> » wrap and widen the menu to
// 923 px); the creation names the space in its title, « New group in
// <space> », on one line. A direct message gets neither.

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the menu of a group row copies its link', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const group = `Linked ${stamp}`
  await createRoom(group, `Words ${stamp}`)
  await signIn({ app, browser, screen })
  const row = screen.getByTestId('room-row').filter({ hasText: group })
  await expect(row).toBeVisible({ timeout: 30_000 })

  await row.click({ button: 'right' })
  await screen.getByRole('menuitem', { name: 'Copy link' }).click()

  // Copied, or told so where the browser refuses the clipboard
  await expect(
    screen.getByText(/Link copied|Your browser blocked copying the link\./)
  ).toBeVisible()
  await expect(screen.getByRole('menu')).toHaveCount(0)
})

test('the menu of a space row copies its link and creates a group in it', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const space = `Hub ${stamp}`
  const { spaceId } = await createSpaceWithChannel(space, `Spoke ${stamp}`)
  await signIn({ app, browser, screen })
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
    .getByRole('menuitem')
    .filter({ hasText: /^New group chat$/ })
    .click()

  await expect.poll(() => browser.url()).toContain('/new/group')
  expect(decodeURIComponent(await browser.url())).toContain(`parent=${spaceId}`)
  await expect(
    screen.getByRole('heading', { name: `New group in ${space}` })
  ).toBeVisible()
})

test('a space with a long name keeps « New group chat » on one line and the menu narrow', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  // 97 characters, the case the ui-auditor measured
  const space =
    `Yearly meeting of every team of the company in Lyon, Paris and Grenoble ${stamp}`
      .padEnd(97, 'x')
      .slice(0, 97)
  expect(space).toHaveLength(97)
  await createSpaceWithChannel(space, `Spoke ${stamp}`)
  await signIn({ app, browser, screen })
  const row = screen.getByTestId('room-row').filter({ hasText: space })
  await expect(row).toBeVisible({ timeout: 30_000 })
  await expect(
    screen.getByRole('button', { name: `Add to ${space}` })
  ).toBeVisible()

  await row.click({ button: 'right' })
  const copy = screen.getByRole('menuitem', { name: 'Copy link' })
  const group = screen
    .getByRole('menuitem')
    .filter({ hasText: /^New group chat$/ })
  await expect(group).toBeVisible()

  // One line: as tall as « Copy link », a one-line item of the same menu
  const copyBox = (await copy.boundingBox())!
  const groupBox = (await group.boundingBox())!
  expect(Math.abs(groupBox.height - copyBox.height)).toBeLessThanOrEqual(1)
  const menuBox = (await screen.getByRole('menu').boundingBox())!
  expect(menuBox.width).toBeLessThanOrEqual(360)

  await group.click()
  const title = screen.getByRole('heading', { name: `New group in ${space}` })
  await expect(title).toBeVisible()
  // The title on one line, cut with an ellipsis, never pushing the page wide
  const lines = await browser.evaluate((name: string) => {
    const heading = [...document.querySelectorAll('h1')].find(each =>
      each.textContent?.includes(name)
    )
    if (!heading) return null
    const style = getComputedStyle(heading)
    return {
      height: heading.getBoundingClientRect().height,
      lineHeight: parseFloat(style.lineHeight),
      overflows: document.documentElement.scrollWidth > window.innerWidth
    }
  }, space)
  expect(lines).not.toBeNull()
  expect(lines!.height).toBeLessThan(lines!.lineHeight * 1.5)
  expect(lines!.overflows).toBe(false)
})

test('a space the user may not add to offers no group in it, a direct message no link', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const foreign = `Not mine ${stamp}`
  await bobSpaceAliceJoined(foreign)
  await createDirectRoom(`Just us ${stamp}`)
  await signIn({ app, browser, screen })
  const spaceRow = screen.getByTestId('room-row').filter({ hasText: foreign })
  await expect(spaceRow).toBeVisible({ timeout: 30_000 })

  await spaceRow.click({ button: 'right' })
  await expect(
    screen.getByRole('menuitem', { name: 'Copy link' })
  ).toBeVisible()
  await expect(
    screen.getByRole('menuitem').filter({ hasText: /^New group chat$/ })
  ).toHaveCount(0)
  await browser.keyboard.press('Escape')

  const directRow = screen
    .getByTestId('room-row')
    .filter({ hasText: `Just us ${stamp}` })
  await directRow.click({ button: 'right' })
  await expect(screen.getByTestId('row-delete-chat')).toBeVisible()
  await expect(screen.getByRole('menuitem', { name: 'Copy link' })).toHaveCount(
    0
  )
  await expect(
    screen.getByRole('menuitem').filter({ hasText: /New group|Create a group/ })
  ).toHaveCount(0)
  await browser.keyboard.press('Escape')
})
