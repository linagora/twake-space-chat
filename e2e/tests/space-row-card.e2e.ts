// Need of 2026-11-28 (Clément, the design of twake-on-matrix#3855): the space
// line shows its name and
// a summary, « N rooms » open, « N rooms · N unread » folded (unread in
// primary, counting messages), no time, no badge, no « + »; a chevron folds
// it. Its rooms keep their time. When open, « Create in space » follows its rooms
// and opens Create in that space. Reverses D777 (the time on the space row).
// Need of 2026-11-29 (Clément, reverses the card of D852): no card, no
// background of its own: the row of a space looks like any other row, and
// its avatar is round like every other avatar.
// Option A: folded, a mention under the space ends the line with « · @ »
// (error colour), and the unread count adds the replies of the threads the
// user takes part in.
import { afterEach, type Browser, test } from '@e2e-dev/web'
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

// Need of 2026-11-29 (Clément): a space name is medium (500) like every other
// row, bold (700) only folded with something waiting in its summary; its
// rooms stay bold when unread.
/** The computed weight of the name of the row named so. */
const weightOf = (browser: Browser, name: string): Promise<string | null> =>
  browser.evaluate((wanted: string) => {
    const found = [
      ...document.querySelectorAll<HTMLElement>('[data-testid="room-name"]')
    ].find(element => element.textContent === wanted)
    return found ? getComputedStyle(found).fontWeight : null
  }, name)

test('a space is a row like the others, round avatar and no card, with its summary and « Create in space »', async ({
  app,
  browser,
  screen
}) => {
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

  await signIn({ app, browser, screen })
  const list = screen.getByTestId('room-list')
  const row = (name: string) =>
    screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row(first)).toBeVisible({ timeout: 30_000 })

  // No card: nothing between the rows of the space and the list draws a
  // background of its own, and the avatar of the space is round
  const looks = await browser.evaluate(
    (names: string[]) => {
      const rowOf = (name: string): HTMLElement | undefined =>
        [
          ...document.querySelectorAll<HTMLElement>('[data-testid="room-row"]')
        ].find(element =>
          [
            ...element.querySelectorAll<HTMLElement>(
              '[data-testid="room-name"]'
            )
          ].some(found => found.textContent === name)
        )
      const isClear = (colour: string): boolean =>
        colour === 'transparent' || colour === 'rgba(0, 0, 0, 0)'
      const painted = (name: string): string[] => {
        const found: string[] = []
        let box = rowOf(name)?.parentElement ?? null
        while (box && box.dataset.testid !== 'room-list') {
          const colour = getComputedStyle(box).backgroundColor
          if (!isClear(colour)) found.push(`${box.tagName} ${colour}`)
          box = box.parentElement
        }
        return found
      }
      const avatar = rowOf(names[0]!)?.querySelector<HTMLElement>(
        '.MuiAvatar-root'
      )
      const size = avatar?.getBoundingClientRect().width ?? 0
      return {
        found: names.map(name => Boolean(rowOf(name))),
        painted: names.flatMap(painted),
        // A circle: the radius is half the side, or more
        isRound: avatar
          ? parseFloat(getComputedStyle(avatar).borderTopLeftRadius) >=
              size / 2 - 0.5 ||
            getComputedStyle(avatar).borderTopLeftRadius === '50%'
          : null
      }
    },
    [space, first, second]
  )
  expect(looks.found).toEqual([true, true, true])
  expect(looks.painted).toEqual([])
  expect(looks.isRound).toBe(true)
  await expect(screen.getByTestId('space-card')).toHaveCount(0)

  // Open: « 2 rooms », no time, no « + » on the space row; its rooms keep a time
  const spaceRow = row(space).first()
  await expect(spaceRow.getByTestId('space-summary')).toHaveText('2 rooms')
  await expect(spaceRow.getByTestId('room-time')).toHaveCount(0)
  await expect(spaceRow.getByTestId('add-to')).toHaveCount(0)
  await expect(row(second).getByTestId('room-time')).toHaveText(/\d/)
  // Open with an unread room inside: the space medium, the room bold
  await expect.poll(() => weightOf(browser, space)).toBe('500')
  await expect.poll(() => weightOf(browser, first)).toBe('700')
  await expect.poll(() => weightOf(browser, second)).toBe('500')

  // « Create in space » after its rooms, in primary
  const addRoom = list.getByRole('button', { name: `Create in space ${space}` })
  await expect(addRoom).toBeVisible()
  await expect(addRoom).toHaveText('Create in space')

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
  // Folded with « · 3 unread »: the space name in bold
  await expect.poll(() => weightOf(browser, space)).toBe('700')
  await expect(
    list.getByRole('button', { name: `Create in space ${space}` })
  ).toHaveCount(0)
  // The unread part is drawn apart from the count of rooms, in primary
  const colours = await browser.evaluate((name: string) => {
    const summary = [
      ...document.querySelectorAll<HTMLElement>('[data-testid="space-summary"]')
    ].find(element =>
      element.closest('[data-testid="room-row"]')?.textContent.includes(name)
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

  // Open again: « Create in space » opens Create in that space
  await screen
    .getByRole('button', { name: `Show the rooms of ${space}` })
    .click()
  await expect(row(first)).toBeVisible()
  await expect.poll(() => weightOf(browser, space)).toBe('500')
  await list.getByRole('button', { name: `Create in space ${space}` }).click()
  await expect(
    screen.getByRole('heading', { level: 1, name: `Create in ${space}` })
  ).toBeVisible()
  // As /new: the search and the contacts, beside the kinds (Clément,
  // 2026-11-29; reverses « no contacts » of D822, D852)
  await expect(screen.getByTestId('create-search')).toBeVisible()
  await screen.getByTestId('create-search').fill('bo')
  await expect(screen.getByTestId('create-contact').first()).toBeVisible({
    timeout: 30_000
  })
  await screen.getByTestId('create-search').fill('')
  await expect
    .poll(() =>
      browser.evaluate(() =>
        new URLSearchParams(window.location.search).get('parent')
      )
    )
    .toBe(spaceId)
})

test('folded, a mention under the space ends its line with « · @ », and followed thread replies count as unread', async ({
  app,
  browser,
  screen
}) => {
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

  await signIn({ app, browser, screen })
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
  await expect.poll(() => weightOf(browser, space)).toBe('700')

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
      element.closest('[data-testid="room-row"]')?.textContent.includes(name)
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
test('at 320 px, the « @ » and the unread count of a folded space stay whole, also with WCAG text spacing', async ({
  app,
  browser,
  screen
}) => {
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

  await signIn({ app, browser, screen })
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
        element.closest('[data-testid="room-row"]')?.textContent.includes(name)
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

// Need of 2026-12-04 (the page of a space as a list, approved from a mockup):
// the page of a space is a list like the room list: a header (kind, members,
// channels), « Your channels » with the last message and the unread count of
// each row, « New group » on that title, no « To join » when every channel is
// joined; a click on a row opens the channel.
test('the page of a space lists its channels as the room list does, and opens one on a click', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const space = `Page ${stamp}`
  const first = `Page one ${stamp}`
  const { spaceId, channelId } = await createSpaceWithChannel(space, first)
  await addChannelToSpace(spaceId, `Page two ${stamp}`)
  await aliceInvitesBob(channelId)
  await joinAs(await login('bob'), channelId)
  for (const text of ['one', 'two', `last ${stamp}`])
    await bobSays(channelId, text)

  await signIn({ app, browser, screen })
  await screen
    .getByTestId('room-row')
    .filter({ hasText: space })
    .first()
    .click()

  const landing = screen.getByTestId('space-landing')
  await expect(landing).toContainText(space, { timeout: 30_000 })
  await expect(landing).toContainText('Private space')
  await expect(landing).toContainText('2 channels')

  // « Your channels · 2 », « New group » with its title, the rows of the list
  const channels = landing.getByTestId('space-channels')
  await expect(channels).toContainText('Your channels')
  await expect(channels).toContainText('2')
  await expect(channels.getByTestId('space-create-channel')).toBeVisible()
  const row = channels.getByTestId('space-channel').filter({ hasText: first })
  await expect(row).toContainText(`last ${stamp}`, { timeout: 30_000 })
  await expect(row.getByTestId('unread-badge')).toHaveText('3')

  // Every channel is joined: nothing to join
  await expect(landing.getByTestId('space-joinable')).toHaveCount(0)
  await expect(landing.getByTestId('space-add-description')).toBeVisible()
  await expectNoAxeViolations(browser)

  await row.click()
  await expect(
    screen.getByRole('heading', { level: 1, name: first })
  ).toBeVisible({ timeout: 30_000 })
})
