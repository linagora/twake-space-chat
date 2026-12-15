import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn } from './flows'
import {
  aliceIgnores,
  aliceSays,
  createRoom,
  createRoomWithStranger,
  strangerReacts
} from './rooms'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user picks a 24-hour clock and a compact layout', async ({
  app,
  browser,
  screen
}) => {
  const name = `Display ${String(Date.now())}`
  await createRoom(name, 'what time is it')
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  // Settings, Appearance (D32): the clock and the reduced view
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await screen.getByTestId('clock-24h').click()
  const settingsRow = screen.getByTestId('open-appearance')
  const comfortable = (await settingsRow.boundingBox())?.height ?? 0
  await screen.getByTestId('density-compact').click()
  // Compact tightens the settings too (D328), never under a 24 px target
  await expect
    .poll(async () => (await settingsRow.boundingBox())?.height ?? 0)
    .toBeLessThan(comfortable)
  expect((await settingsRow.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(
    24
  )
  // The order of the room list lives here too, not above the list
  await screen.getByTestId('order-sections').click()
  await expect(screen.getByTestId('clock-24h')).toBeChecked()

  await screen.getByTestId('nav-chat').click()
  // Grouped by kind, under titles (D190)
  await expect(
    screen.getByTestId('room-list').getByText('Groups', { exact: true })
  ).toBeVisible({ timeout: 30_000 })
  await openRoom({ screen }, name)
  // The menu of a message follows Compact: items 24 px high, the WCAG 2.2 AA floor
  const first = screen.getByTestId('message').first()
  await first.getByTestId('message-hover').hover()
  await first.getByTestId('message-more').click()
  await expect(screen.getByTestId('message-menu-items')).toBeVisible()
  const itemHeights = await browser.evaluate(() =>
    [
      ...document.querySelectorAll(
        '[data-testid="message-menu-items"] [role="menuitem"]'
      )
    ].map(item => item.getBoundingClientRect().height)
  )
  expect(itemHeights.length).toBeGreaterThan(0)
  expect(Math.max(...itemHeights)).toBe(24)
  await browser.keyboard.press('Escape')
  // Compact keeps the badge of the kind, 14 px on the 32 px avatar, once
  // the room is read: an unread count takes its place (2026-11-06)
  const roomBadge = screen
    .getByTestId('room-row')
    .filter({ hasText: name })
    .getByTestId('room-kind-badge')
  await expect(roomBadge).toBeVisible({ timeout: 30_000 })
  expect((await roomBadge.boundingBox())?.width).toBe(14)
  // « bob, 14:32 »: two digits for the hour, no AM or PM
  await expect(
    screen.getByTestId('message').filter({ hasText: 'what time is it' })
  ).toHaveAttribute('aria-label', /, \d{2}:\d{2}$/)
  // Its info beside it: both headers end on the same line, in compact too
  await showRoomInfo({ screen })
  const headerBottom = async (
    pane: ReturnType<typeof screen.getByTestId>
  ): Promise<number> => {
    const box = await pane.getByTestId('pane-header').first().boundingBox()
    return (box?.y ?? 0) + (box?.height ?? 0)
  }
  await expect(screen.getByTestId('info-panel')).toBeVisible()
  expect(await headerBottom(screen.getByTestId('info-panel'))).toBe(
    await headerBottom(screen.getByRole('main'))
  )

  // Back to the defaults for the tests that follow in this browser
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await screen.getByTestId('clock-auto').click()
  await screen.getByTestId('density-comfortable').click()
  await screen.getByTestId('order-recent').click()
})

test('the first visit asks how the app looks, and the settings hold the rest', async ({
  app,
  browser,
  screen
}) => {
  const name = `Personal ${String(Date.now())}`
  await createRoom(name, 'something new')
  await signIn({ app, browser, screen }, 'alice', { isFirstVisit: true })

  // Once per browser (D261): layout, order of the list, theme, step by step,
  // with a live preview of the room list
  const dialog = screen.getByTestId('personalize-dialog')
  await expect(dialog).toBeVisible({ timeout: 30_000 })
  const previews = screen.getByTestId('personalize-preview')
  const rowHeight = (density: string): Promise<number> =>
    browser.evaluate(
      d =>
        document
          .querySelector(`[data-density="${d}"] [data-testid="preview-row"]`)
          ?.getBoundingClientRect().height ?? 0,
      density
    )
  await expect(screen.getByTestId('personalize-step')).toHaveText('Step 1 of 6')
  await expect(screen.getByTestId('personalize-back')).toHaveCount(0)
  // One card per choice, each with its own preview: airy rows taller
  await expect(previews).toHaveCount(2)
  expect(await rowHeight('compact')).toBeLessThan(
    await rowHeight('comfortable')
  )
  // A click on the preview of a card chooses the card
  await browser
    // The card, a label, holds the preview and takes its clicks
    .locator(
      'label:has([data-testid="personalize-preview"][data-density="compact"])'
    )
    .click()
  await expect(screen.getByTestId('personalize-compact')).toBeChecked()
  await expectNoAxeViolations(browser)

  await screen.getByTestId('personalize-next').click()
  await expect(screen.getByTestId('personalize-step')).toHaveText('Step 2 of 6')
  const channels = (order: string) =>
    browser
      .locator(`[data-room-order="${order}"]`)
      .getByText('Groups', { exact: true })
  await expect(previews).toHaveCount(2)
  await expect(channels('recent')).toHaveCount(0)
  await expect(channels('sections')).toBeVisible()
  await screen.getByTestId('personalize-sections').click()
  await expect(screen.getByTestId('personalize-sections')).toBeChecked()
  await screen.getByTestId('personalize-back').click()
  await expect(screen.getByTestId('personalize-compact')).toBeChecked()
  await screen.getByTestId('personalize-next').click()
  await screen.getByTestId('personalize-next').click()
  await expect(screen.getByTestId('personalize-step')).toHaveText('Step 3 of 6')
  await expectNoAxeViolations(browser)
  // Read receipts, message field and messages: each a step with its previews
  for (const [step, id] of [
    ['4', 'personalize-seen-ticks'],
    ['5', 'personalize-composer-new'],
    ['6', 'personalize-align-own-right']
  ]) {
    await screen.getByTestId('personalize-next').click()
    await expect(screen.getByTestId('personalize-step')).toHaveText(
      `Step ${step} of 6`
    )
    await expect(screen.getByTestId(id)).toBeVisible()
    await expectNoAxeViolations(browser)
  }
  await expect(screen.getByTestId('personalize-next')).toHaveCount(0)
  await screen.getByTestId('personalize-done').click()
  await expect(dialog).toHaveCount(0)

  // By category, the rooms with new messages first
  const list = screen.getByTestId('room-list')
  await expect(list.getByText('New messages', { exact: true })).toBeVisible({
    timeout: 30_000
  })
  await expect(list.getByText(name)).toBeVisible()
  await app.open('/')
  await expect(list).toBeVisible({ timeout: 30_000 })
  await expect(dialog).toHaveCount(0)

  // Settings, Personalization: background, greys; « Do not disturb » is no
  // longer there, it is the bell of the room list (D646, D792)
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await screen.getByTestId('wallpaper-none').click()
  await screen.getByTestId('toggle-grayscale').click()
  await expect(screen.getByTestId('toggle-do_not_disturb')).toHaveCount(0)
  const root = (): Promise<string> =>
    browser.evaluate(() =>
      [
        document.documentElement.dataset.wallpaper,
        document.documentElement.dataset.grayscale !== undefined
      ].join(' ')
    )
  await expect.poll(root).toBe('none true')

  // The text size scales the whole app, not only the bubbles, at once
  const headingHeight = (): Promise<number> =>
    browser.evaluate(
      () =>
        Array.from(document.querySelectorAll('h2'))
          .find(h => h.textContent === 'Text size')
          ?.getBoundingClientRect().height ?? 0
    )
  // and the labels of the bottom bar, sized by the app itself
  const navSize = (): Promise<number> =>
    browser.evaluate(() => {
      const label = document.querySelector('[data-testid="nav-chat"]')
      const text = label?.querySelector('.MuiTypography-caption')
      return text ? parseFloat(getComputedStyle(text).fontSize) : 0
    })
  const normal = await headingHeight()
  const normalNav = await navSize()
  await screen.getByTestId('text-size-large').click()
  await expect.poll(headingHeight).toBeGreaterThan(normal * 1.1)
  await expect.poll(navSize).toBeGreaterThan(normalNav * 1.1)
  await screen.getByTestId('text-size-normal').click()
  await expect.poll(headingHeight).toBe(normal)

  // Back to the defaults for the tests that follow in this browser
  await screen.getByTestId('wallpaper-default').click()
  await screen.getByTestId('toggle-grayscale').click()
  await screen.getByTestId('density-comfortable').click()
  await screen.getByTestId('order-recent').click()
  await expect.poll(root).toBe('default false')
})

// Clément, 2026-11-09 (D646): the Language first, the autoplay of animated
// images out of the layout, and « Do not disturb » a button of the room list
// (a moon until D792, now a bell). Since 2026-11-10 (Clément) it is the
// master push rule of the account: off for alice, never switched here (it
// would silence every session of hers); do-not-disturb.e2e.ts switches it,
// as erin (D652).
// Since D654 the Activity bell is a tab of the bottom bar: the Do not
// disturb bell sits left of the create pen.
test('the appearance starts with the language, and « Do not disturb » is a bell of the room list', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  // The rule is off: the bell says so, left of the create pen
  const dndBell = screen.getByTestId('nav-dnd')
  await expect(dndBell).toHaveAccessibleName('Do not disturb')
  await expect(dndBell).toHaveAttribute('aria-pressed', 'false', {
    timeout: 30_000
  })
  const dndBellBox = await dndBell.boundingBox()
  const penBox = await screen.getByTestId('create-room').boundingBox()
  expect((dndBellBox?.x ?? 0) + (dndBellBox?.width ?? 0)).toBeLessThanOrEqual(
    penBox?.x ?? 0
  )
  expect(Math.abs((dndBellBox?.y ?? 0) - (penBox?.y ?? 0))).toBeLessThan(4)
  await expectNoAxeViolations(browser)

  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  const top = async (testId: string): Promise<number> =>
    (await screen.getByTestId(testId).boundingBox())?.y ?? 0
  await expect(screen.getByTestId('theme-system')).toBeAttached({
    timeout: 30_000
  })
  expect(await top('language')).toBeLessThan(await top('theme-system'))
  expect(await top('toggle-autoplay')).toBeLessThan(
    await top('density-comfortable')
  )
  await expect(screen.getByTestId('toggle-do_not_disturb')).toHaveCount(0)
})

test('the text of a message can stay out of the notifications', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-notifications').click()

  // Shown by default; it only applies once browser notifications are on
  await expect(screen.getByTestId('notification-text')).toBeChecked()
})

test('a user ignores someone, then sees their messages again', async ({
  app,
  browser,
  screen
}) => {
  const name = `Ignore ${String(Date.now())}`
  await createRoomWithStranger(name, 'unwanted words')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const timeline = screen.getByTestId('timeline')
  await expect(timeline).toContainText('unwanted words')

  await screen
    .getByRole('button', { name: /^View the profile of stranger/ })
    .first()
    .click()
  await screen.getByTestId('profile-ignore').click()
  await screen.getByTestId('confirm').click()
  await expect(timeline).not.toContainText('unwanted words')

  await expect(screen.getByTestId('profile-ignore')).toContainText(
    'Unblock user'
  )
  await screen.getByTestId('profile-ignore').click()
  await expect(timeline).toContainText('unwanted words')
})

test('a user picks a large text and every message on the left', async ({
  app,
  browser,
  screen
}) => {
  const name = `Align ${String(Date.now())}`
  const roomId = await createRoom(name, 'bob words')
  await aliceSays(roomId, 'alice words')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const own = screen.getByTestId('message').filter({ hasText: 'alice words' })
  await expect(own).toBeVisible()
  const centre = (testId: string): Promise<{ x: number; width: number }> =>
    browser.evaluate((id: string) => {
      const rect = Array.from(
        document.querySelectorAll(`[data-testid="${id}"]`)
      )
        .find(el => el.textContent.includes('alice words'))
        ?.querySelector('[data-testid="message-hover"]')
        ?.getBoundingClientRect()
      const pane = document.querySelector('[data-testid="timeline"]')
      const box = pane?.getBoundingClientRect()
      return rect && box
        ? { x: rect.left + rect.width / 2, width: box.left + box.width / 2 }
        : { x: 0, width: 0 }
    }, testId)
  const right = await centre('message')
  expect(right.x).toBeGreaterThan(right.width)

  // A right click on the row of the room: where its menu opens from the pointer
  const menuOffset = async (): Promise<{ x: number; y: number }> => {
    const point = await browser.evaluate((room: string) => {
      const row = Array.from(document.querySelectorAll('li')).find(li =>
        li.textContent.includes(room)
      )
      const box = row?.getBoundingClientRect()
      if (!row || !box) return { x: 0, y: 0 }
      const at = { clientX: box.left + 40, clientY: box.top + box.height / 2 }
      row.dispatchEvent(
        new MouseEvent('contextmenu', {
          bubbles: true,
          cancelable: true,
          ...at
        })
      )
      return { x: at.clientX, y: at.clientY }
    }, name)
    const menu = screen.getByTestId('mark-unread')
    await expect(menu).toBeVisible()
    const item = await menu.boundingBox()
    await browser.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
    return { x: (item?.x ?? 0) - point.x, y: (item?.y ?? 0) - point.y }
  }
  const atNormal = await menuOffset()

  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await screen.getByTestId('text-size-large').click()
  await screen.getByTestId('align-left').click()
  await screen.getByTestId('nav-chat').click()
  await openRoom({ screen }, name)
  await expect(own).toBeVisible()
  const left = await centre('message')
  expect(left.x).toBeLessThan(left.width)
  // The size of the whole app, not of the bubbles alone
  await expect
    .poll(() =>
      browser.evaluate(() => document.documentElement.dataset.textSize)
    )
    .toBe('large')
  // A menu still opens at the pointer with the large text (a CSS zoom put
  // it up to 90 px away)
  const atLarge = await menuOffset()
  expect(Math.abs(atLarge.x - atNormal.x)).toBeLessThan(12)
  expect(Math.abs(atLarge.y - atNormal.y)).toBeLessThan(12)

  // Back to the defaults for the tests that follow in this browser
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await screen.getByTestId('text-size-normal').click()
  await screen.getByTestId('align-own-right').click()
})

test('a banner tells the user the browser is offline, then goes away', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('offline-banner')).toBeHidden()

  const setOnline = (isOnline: boolean): Promise<void> =>
    browser.evaluate((online: boolean) => {
      Object.defineProperty(navigator, 'onLine', {
        configurable: true,
        get: () => online
      })
      window.dispatchEvent(new Event(online ? 'online' : 'offline'))
    }, isOnline)
  await setOnline(false)
  await expect(screen.getByTestId('offline-banner')).toBeVisible()
  // It pushes the frame down: it slides in rather than jolts (D34)
  expect(
    await browser.evaluate(() => {
      const banner = document.querySelector(
        '[data-testid="offline-banner"]'
      )?.parentElement
      return banner ? getComputedStyle(banner).animationDuration : 'none'
    })
  ).toBe('0.2s')
  await expect(
    screen.getByRole('status').filter({ hasText: 'offline' })
  ).toBeVisible()
  await setOnline(true)
  await expect(screen.getByTestId('offline-banner')).toBeHidden()
})

test('the 24-hour clock is the one of the times in the room list', async ({
  app,
  browser,
  screen
}) => {
  const name = `Clock ${String(Date.now())}`
  await createRoom(name, 'what time is it')
  await signIn({ app, browser, screen })
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await screen.getByTestId('clock-24h').click()
  await screen.getByTestId('nav-chat').click()
  // Read: an unread row hides its time while its count shows (2026-11-06)
  await openRoom({ screen }, name)
  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row.getByTestId('unread-badge')).toHaveCount(0, {
    timeout: 30_000
  })

  // Two digits for the hour, no AM or PM, whatever the language
  await expect(row.getByTestId('room-time')).toHaveText(/^\d{2}:\d{2}$/, {
    timeout: 30_000
  })

  // Back to the defaults for the tests that follow in this browser
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await screen.getByTestId('clock-auto').click()
})

test('an ignored person leaves the preview and the unread count of the room list', async ({
  app,
  browser,
  screen
}) => {
  const name = `Ignored list ${String(Date.now())}`
  const { strangerId } = await createRoomWithStranger(name, 'unwanted words')
  await signIn({ app, browser, screen })
  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row.getByTestId('room-preview')).toHaveText('unwanted words', {
    timeout: 30_000
  })
  await expect(row.getByTestId('unread-badge')).toBeVisible()

  await aliceIgnores(strangerId)
  await expect(row).not.toContainText('unwanted words', { timeout: 30_000 })
  await expect(row.getByTestId('unread-badge')).toHaveCount(0)
})

test('the reactions of an ignored person leave the messages', async ({
  app,
  browser,
  screen
}) => {
  const name = `Ignored reaction ${String(Date.now())}`
  const { roomId, strangerId } = await createRoomWithStranger(name, 'hello')
  const eventId = await aliceSays(roomId, 'Reacted message')
  await strangerReacts(strangerId, roomId, eventId, '😀')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const message = screen
    .getByTestId('message')
    .filter({ hasText: 'Reacted message' })
  await expect(message.getByTestId('reaction')).toContainText('😀', {
    timeout: 30_000
  })

  await aliceIgnores(strangerId)
  await expect(message.getByTestId('reaction')).toHaveCount(0, {
    timeout: 30_000
  })
})

test('a message sent while the browser is offline shows in the timeline at once', async ({
  app,
  browser,
  screen
}) => {
  const name = `Offline ${String(Date.now())}`
  await createRoom(name, 'before the cut')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect(
    screen.getByTestId('message').filter({ hasText: 'before the cut' })
  ).toBeVisible({ timeout: 30_000 })
  // The data of the screen is the client's, in the worker: no network needed
  await browser.evaluate(() => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      get: () => false
    })
    window.dispatchEvent(new Event('offline'))
  })
  await expect(screen.getByTestId('offline-banner')).toBeVisible()
  const input = screen.getByTestId('composer-input')
  await input.fill('sent while offline')
  await input.press('Enter')
  await expect(
    screen.getByTestId('message').filter({ hasText: 'sent while offline' })
  ).toBeVisible({ timeout: 5000 })
})

test('high contrast is switched on in the settings and kept', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()

  const contrast = (): Promise<string> =>
    browser.evaluate(() => document.documentElement.dataset.contrast ?? 'off')
  await expect.poll(contrast).toBe('off')
  await screen.getByTestId('toggle-high_contrast').click()
  await expect(screen.getByTestId('toggle-high_contrast')).toBeChecked()
  await expect.poll(contrast).toBe('more')
  await expectNoAxeViolations(browser)

  // The choice survives a reload
  await browser.reload()
  await expect.poll(contrast).toBe('more')

  // Back to the default for the tests that follow in this browser
  await screen.getByTestId('toggle-high_contrast').click()
  await expect.poll(contrast).toBe('off')
})
