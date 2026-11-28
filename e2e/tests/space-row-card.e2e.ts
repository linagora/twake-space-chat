// Need of 2026-11-28 (Clément, the design of twake-on-matrix#3855): a space
// and its open rooms sit in one raised card. The space line shows its name and
// a summary, « N rooms » open, « N rooms · N unread » folded (unread in
// primary, counting messages), no time, no badge, no « + »; a chevron folds
// it. Its rooms keep their time. When open, « Add a room » ends the card and
// opens Create in that space. Reverses D777 (the time on the space row).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import {
  addChannelToSpace,
  aliceInvitesBob,
  bobSays,
  createSpaceWithChannel,
  joinAs,
  login
} from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a space and its rooms sit in one card, with its summary and « Add a room »', async fixtures => {
  const { screen, browser } = fixtures
  const stamp = String(Date.now())
  const space = `Card ${stamp}`
  const first = `Card one ${stamp}`
  const second = `Card two ${stamp}`
  const { spaceId, channelId } = await createSpaceWithChannel(space, first)
  await addChannelToSpace(spaceId, second)
  // Bob writes 3 messages in the first room: unread for Alice
  await aliceInvitesBob(channelId)
  await joinAs(await login('bob'), channelId)
  for (const text of ['one', 'two', 'three']) await bobSays(channelId, text)

  await signIn(fixtures)
  const card = screen.getByTestId('space-card').filter({ hasText: space })
  const row = (name: string) =>
    screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row(first)).toBeVisible({ timeout: 30_000 })

  // One card for the space and its two rooms
  await expect(card).toBeVisible()
  await expect(card.getByTestId('room-row')).toHaveCount(3)
  // Raised from the list: its surface is not the background of the list
  const surfaces = await browser.evaluate((name: string) => {
    const box = [
      ...document.querySelectorAll<HTMLElement>('[data-testid="space-card"]')
    ].find(element => element.textContent.includes(name))
    const list = document.querySelector('[data-testid="room-list"]')
    return {
      card: box ? getComputedStyle(box).backgroundColor : null,
      radius: box ? getComputedStyle(box).borderTopLeftRadius : null,
      list: list ? getComputedStyle(list).backgroundColor : null
    }
  }, space)
  expect(surfaces.card).not.toBeNull()
  expect(surfaces.card).not.toBe(surfaces.list)
  expect(surfaces.radius).not.toBe('0px')

  // Open: « 2 rooms », no time, no « + » on the space row; its rooms keep a time
  const spaceRow = row(space).first()
  await expect(spaceRow.getByTestId('space-summary')).toHaveText('2 rooms')
  await expect(spaceRow.getByTestId('room-time')).toHaveCount(0)
  await expect(spaceRow.getByTestId('add-to')).toHaveCount(0)
  await expect(row(second).getByTestId('room-time')).toHaveText(/\d/)

  // « Add a room » ends the card, in primary
  const addRoom = card.getByText('Add a room')
  await expect(addRoom).toBeVisible()

  // Folded: the rooms go, the summary counts the unread messages
  await screen
    .getByRole('button', { name: `Hide the rooms of ${space}` })
    .click()
  await expect(row(first)).toHaveCount(0)
  await expect(spaceRow.getByTestId('space-summary')).toHaveText(
    '2 rooms · 3 unread',
    { timeout: 30_000 }
  )
  await expect(spaceRow.getByTestId('unread-badge')).toHaveCount(0)
  await expect(spaceRow.getByTestId('room-time')).toHaveCount(0)
  await expect(card.getByText('Add a room')).toHaveCount(0)
  // The unread part is drawn apart from the count of rooms, in primary
  const colours = await browser.evaluate((name: string) => {
    const summary = [
      ...document.querySelectorAll<HTMLElement>('[data-testid="space-summary"]')
    ].find(element =>
      element.closest('[data-testid="space-card"]')?.textContent.includes(name)
    )
    const unread = [
      ...(summary?.querySelectorAll<HTMLElement>('*') ?? [])
    ].find(element => element.textContent === '3 unread')
    return {
      summary: summary ? getComputedStyle(summary).color : null,
      unread: unread ? getComputedStyle(unread).color : null
    }
  }, space)
  expect(colours.unread).not.toBeNull()
  expect(colours.unread).not.toBe(colours.summary)

  // Open again: « Add a room » opens Create in that space
  await screen
    .getByRole('button', { name: `Show the rooms of ${space}` })
    .click()
  await expect(row(first)).toBeVisible()
  await card.getByText('Add a room').click()
  await expect(
    screen.getByRole('heading', { level: 1, name: `Create in ${space}` })
  ).toBeVisible()
  await expect
    .poll(() =>
      browser.evaluate(() =>
        new URLSearchParams(window.location.search).get('parent')
      )
    )
    .toBe(spaceId)
})
