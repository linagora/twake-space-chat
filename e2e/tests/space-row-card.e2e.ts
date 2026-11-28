// Need of 2026-11-28 (Clément, the design of twake-on-matrix#3855): a space
// and its open rooms sit in one raised card. The space line shows its name and
// a summary, « N rooms » open, « N rooms · N unread » folded (unread in
// primary, counting messages), no time, no badge, no « + »; a chevron folds
// it. Its rooms keep their time. When open, « Add a room » ends the card and
// opens Create in that space. Reverses D777 (the time on the space row).
// Option A: folded, a mention under the space ends the line with « · @ »
// (error colour), and the unread count adds the replies of the threads the
// user takes part in.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import {
  addChannelToSpace,
  aliceInvitesBob,
  aliceSays,
  bobMentionsAlice,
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

test('folded, a mention under the space ends its line with « · @ », and followed thread replies count as unread', async fixtures => {
  const { screen, browser } = fixtures
  const stamp = String(Date.now())
  const space = `Mention card ${stamp}`
  const named = `Mention one ${stamp}`
  const threaded = `Mention two ${stamp}`
  const { spaceId, channelId } = await createSpaceWithChannel(space, named)
  const threadRoomId = await addChannelToSpace(spaceId, threaded)
  await aliceInvitesBob(channelId)
  await aliceInvitesBob(threadRoomId)
  // Bob names alice once in the first room: 1 unread, a mention
  await bobMentionsAlice(channelId, `alice, look ${stamp}`)
  // Alice writes a root and takes part in its thread: nothing unread yet
  const rootId = await aliceSays(threadRoomId, `Root ${stamp}`)
  await aliceSays(threadRoomId, `Alice in the thread ${stamp}`, rootId)

  await signIn(fixtures)
  const row = (name: string) =>
    screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row(named)).toBeVisible({ timeout: 30_000 })
  const spaceRow = row(space).first()
  await screen
    .getByRole('button', { name: `Hide the rooms of ${space}` })
    .click()
  await expect(row(named)).toHaveCount(0)

  // Folded: « 2 rooms · 1 unread · @ », and no badge at the right of the row
  const summary = spaceRow.getByTestId('space-summary')
  await expect(summary).toHaveText('2 rooms · 1 unread · @', {
    timeout: 30_000
  })
  await expect(spaceRow.getByTestId('unread-badge')).toHaveCount(0)

  // Bob answers twice in the thread alice follows: they add to the unread
  await bobSays(threadRoomId, `First answer ${stamp}`, rootId)
  await bobSays(threadRoomId, `Second answer ${stamp}`, rootId)
  await expect(summary).toHaveText('2 rooms · 3 unread · @', {
    timeout: 30_000
  })
  await expect(spaceRow.getByTestId('unread-badge')).toHaveCount(0)

  // The « @ » in the error colour, the unread part in primary
  const colours = await browser.evaluate((name: string) => {
    const resolve = (variable: string): string => {
      const probe = document.createElement('span')
      probe.style.color = `var(${variable})`
      document.body.appendChild(probe)
      const value = getComputedStyle(probe).color
      probe.remove()
      return value
    }
    const line = [
      ...document.querySelectorAll<HTMLElement>('[data-testid="space-summary"]')
    ].find(element =>
      element.closest('[data-testid="space-card"]')?.textContent.includes(name)
    )
    const part = (text: string): HTMLElement | undefined =>
      [...(line?.querySelectorAll<HTMLElement>('*') ?? [])].find(
        element => element.textContent === text
      )
    const colourOf = (element: HTMLElement | undefined): string | null =>
      element ? getComputedStyle(element).color : null
    return {
      primary: resolve('--twake-palette-primary-main'),
      error: resolve('--twake-palette-error-main'),
      unread: colourOf(part('3 unread')),
      mention: colourOf(part('@'))
    }
  }, space)
  expect(colours.unread).toBe(colours.primary)
  expect(colours.mention).toBe(colours.error)
})

// ui-auditor, 2026-11-28: at 320 px the folded summary was cut from its end,
// the « @ » first. « · N unread » and « · @ » are never cut; only « N rooms »
// ellipsizes. Also under the text spacing of WCAG 1.4.12.
test('at 320 px, the « @ » and the unread count of a folded space stay whole, also with WCAG text spacing', async fixtures => {
  const { screen, browser } = fixtures
  const stamp = String(Date.now())
  const space = `Narrow card ${stamp}`
  const named = `Narrow one ${stamp}`
  const { spaceId, channelId } = await createSpaceWithChannel(space, named)
  await addChannelToSpace(spaceId, `Narrow two ${stamp}`)
  await addChannelToSpace(spaceId, `Narrow three ${stamp}`)
  await addChannelToSpace(spaceId, `Narrow four ${stamp}`)
  await aliceInvitesBob(channelId)
  await bobMentionsAlice(channelId, `alice, look ${stamp}`)
  for (const text of ['one', 'two']) await bobSays(channelId, text)

  await signIn(fixtures)
  await browser.setViewport({ width: 320, height: 640 })
  const row = (name: string) =>
    screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row(named)).toBeVisible({ timeout: 30_000 })
  await screen
    .getByRole('button', { name: `Hide the rooms of ${space}` })
    .click()
  await expect(row(named)).toHaveCount(0)
  const summary = row(space).first().getByTestId('space-summary')
  await expect(summary).toHaveText('4 rooms · 3 unread · @', {
    timeout: 30_000
  })

  /** Where the « @ » and « 3 unread » end, against the end of the summary. */
  const measure = () =>
    browser.evaluate((name: string) => {
      const line = [
        ...document.querySelectorAll<HTMLElement>(
          '[data-testid="space-summary"]'
        )
      ].find(element =>
        element
          .closest('[data-testid="space-card"]')
          ?.textContent.includes(name)
      )
      const part = (text: string) => {
        const element = [
          ...(line?.querySelectorAll<HTMLElement>('*') ?? [])
        ].find(found => found.textContent === text)
        if (!element) return null
        const box = element.getBoundingClientRect()
        return {
          right: box.right,
          width: box.width,
          clipped: element.scrollWidth > element.clientWidth,
          hidden: getComputedStyle(element).visibility === 'hidden'
        }
      }
      return {
        right: line ? line.getBoundingClientRect().right : null,
        mention: part('@'),
        unread: part('3 unread')
      }
    }, space)
  const expectWhole = async () => {
    const found = await measure()
    expect(found.right).not.toBeNull()
    for (const part of [found.mention, found.unread]) {
      expect(part).not.toBeNull()
      expect(part!.width).toBeGreaterThan(0)
      expect(part!.hidden).toBe(false)
      expect(part!.clipped).toBe(false)
      expect(part!.right).toBeLessThanOrEqual(found.right! + 0.5)
    }
  }
  await expectWhole()

  // WCAG 1.4.12 text spacing, as the bookmarklet of the W3C injects it
  await browser.evaluate(() => {
    const style = document.createElement('style')
    style.textContent = `* {
      line-height: 1.5 !important;
      letter-spacing: 0.12em !important;
      word-spacing: 0.16em !important;
    }
    p { margin-bottom: 2em !important; }`
    document.head.appendChild(style)
  })
  await expectWhole()

  await browser.setViewport({ width: 1280, height: 720 })
})
