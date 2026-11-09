// Chat on a touch screen (Emil skills audit, mobile-native and gestures,
// Dxxx): a long press on a message opens its « … » menu where the finger is,
// as a right click does (D171, D234), the toolbar of a message shows on hover
// with a mouse only, a tap leaves no hover look behind, the close button of
// the mini player shows without a hover, the search fields are 16 px (iOS
// zooms into a smaller one), and the frame keeps clear of the notch and of
// the home indicator. The runner has no touch: `touch.ts` makes its Chromium
// answer every media query as a phone does.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { cssOf, openRoom, signIn, startCall } from './flows'
import { createRoom } from './rooms'
import {
  drawnOpacityOf,
  emulateTouchScreen,
  longPress,
  lookOf,
  restAway,
  restOn
} from './touch'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const MOV = new URL('../fixtures/screen-recording.mov', import.meta.url)
  .pathname

/** The one message of a room just made: what bob said in it. */
const MESSAGE = '[data-testid="message-hover"]'

test('on a touch screen a long press on a message opens its actions where the finger is', async fixtures => {
  const { screen, browser } = fixtures
  const stamp = String(Date.now())
  const name = `Touch press ${stamp}`
  const text = `Hold me down, a message long enough to be pressed far from its menu ${stamp}`
  await createRoom(name, text)
  await emulateTouchScreen(fixtures)
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await expect(screen.getByText(text)).toBeVisible({ timeout: 30_000 })

  // The finger on the first words of the bubble, far from its « … »
  const box = await screen.getByText(text).boundingBox()
  if (!box) throw new Error('the message is not on screen')
  const finger = { x: Math.round(box.x + 12), y: Math.round(box.y + 8) }
  await longPress(fixtures, MESSAGE, finger)

  const menu = screen.getByRole('menu', { name: 'Message actions' })
  await expect(menu).toBeVisible()
  // Where the finger is: the menu opens at that point (up to the 16 px it
  // keeps from the edges of the page)
  const paper = await browser.evaluate(() => {
    const element = document
      .querySelector('[role="menu"][aria-label="Message actions"]')
      ?.closest('.MuiPopover-paper')
    const rect = element?.getBoundingClientRect()
    return rect
      ? {
          left: rect.left,
          top: rect.top,
          right: rect.right,
          bottom: rect.bottom
        }
      : null
  })
  if (!paper) throw new Error('no menu paper')
  const dx = Math.max(paper.left - finger.x, 0, finger.x - paper.right)
  const dy = Math.max(paper.top - finger.y, 0, finger.y - paper.bottom)
  expect(Math.hypot(dx, dy)).toBeLessThanOrEqual(16)
  // The click that ended the press closed nothing: the menu stays open
  await expect(menu).toBeVisible()
  await browser.keyboard.press('Escape')
  await expect(menu).toBeHidden()
})

test('on a touch screen a message under the finger keeps its toolbar hidden: the menu is a long press away', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const name = `Touch toolbar ${stamp}`
  const text = `No hover here ${stamp}`
  await createRoom(name, text)
  await emulateTouchScreen(fixtures)
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await expect(screen.getByText(text)).toBeVisible({ timeout: 30_000 })

  // A tap on the message leaves the pointer on it, as a phone keeps its
  // hover: Reply and « … » stay hidden and take no tap
  await screen.getByText(text).click()
  await restOn(fixtures, MESSAGE)
  expect(
    await drawnOpacityOf(
      fixtures,
      `${MESSAGE} [data-testid="message-reply-quick"]`
    )
  ).toBe(0)
  expect(
    await drawnOpacityOf(fixtures, `${MESSAGE} [data-testid="message-more"]`)
  ).toBe(0)
})

test('with a mouse the toolbar of a message still shows on hover', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const name = `Mouse toolbar ${stamp}`
  const text = `Hover me ${stamp}`
  await createRoom(name, text)
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await expect(screen.getByText(text)).toBeVisible({ timeout: 30_000 })

  await restOn(fixtures, MESSAGE)
  await expect
    .poll(() =>
      drawnOpacityOf(fixtures, `${MESSAGE} [data-testid="message-more"]`)
    )
    .toBe(1)
})

test('on a touch screen a tap leaves no hover look on the send button, the bottom bar, the chips and the rooms', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const name = `Touch sticky ${stamp}`
  await createRoom(name, `Sticky hover ${stamp}`)
  await emulateTouchScreen(fixtures)
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await expect(screen.getByTestId('composer')).toBeVisible({ timeout: 30_000 })
  // The send button shows once there is something to send
  await screen.getByTestId('composer-input').fill('Draft')
  await expect(screen.getByTestId('composer-send')).toBeVisible()

  const controls = [
    '[data-testid="composer-send"]',
    '[data-testid="nav-contacts"]',
    '[data-testid="nav-chat"]',
    '[data-testid="open-settings"]',
    // A chip of the filters of the list, the one chosen and another
    '[data-testid^="filter-"][aria-pressed="true"]',
    '[data-testid^="filter-"][aria-pressed="false"]',
    // The open room, selected, and another row
    '[data-testid="room-row"][aria-current="page"]',
    '[data-testid="room-row"]:not([aria-current="page"])'
  ]
  const stuck: string[] = []
  for (const control of controls) {
    await restAway(fixtures)
    const atRest = await lookOf(fixtures, control)
    // Where a tap leaves the pointer on a phone
    await restOn(fixtures, control)
    const tapped = await lookOf(fixtures, control)
    if (JSON.stringify(tapped) !== JSON.stringify(atRest)) stuck.push(control)
  }
  expect(stuck).toEqual([])
})

test('on a touch screen the microphone and the camera show their state right after a tap', async fixtures => {
  const { screen, app } = fixtures
  const stamp = String(Date.now())
  const roomId = await createRoom(`Touch call ${stamp}`, 'Tap the mic')
  await emulateTouchScreen(fixtures)
  await signIn(fixtures)
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)
  await startCall(fixtures)
  await screen.getByTestId('join-call').click()
  await expect(screen.getByTestId('call-stage')).toBeVisible({
    timeout: 60_000
  })

  for (const control of ['call-microphone', 'call-camera']) {
    const button = screen.getByTestId(control)
    await expect(button).toHaveAttribute('aria-busy', 'false', {
      timeout: 15_000
    })
    const before = await button.getAttribute('aria-pressed')
    // A tap: the pointer stays on the button, as a finger leaves its hover
    await button.click()
    await expect(button).not.toHaveAttribute('aria-pressed', before ?? '', {
      timeout: 15_000
    })
    const tapped = await cssOf(
      fixtures,
      `[data-testid="${control}"]`,
      'background-color'
    )
    await restAway(fixtures)
    const atRest = await cssOf(
      fixtures,
      `[data-testid="${control}"]`,
      'background-color'
    )
    // The look of its new state, not the tint of a hover over it
    expect(tapped).toBe(atRest)
  }

  await screen.getByTestId('leave-call').click()
  await expect(screen.getByTestId('call-stage')).toHaveCount(0)
})

test('on a touch screen the mini player shows its close button without a hover', async fixtures => {
  const { screen, browser } = fixtures
  const stamp = String(Date.now())
  const name = `Touch mini ${stamp}`
  await createRoom(name, 'A clip to fold')
  await emulateTouchScreen(fixtures)
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await screen.getByTestId('composer-file').setInputFiles(MOV)
  await screen
    .getByTestId('attachment-dialog')
    .getByTestId('composer-send')
    .click()
  const preview = screen.getByTestId('video-preview')
  await expect(preview.getByTestId('video-play')).toBeVisible({
    timeout: 30_000
  })
  await preview.getByTestId('video-play').click()
  const viewer = screen.getByTestId('image-viewer')
  await expect(viewer).toBeVisible({ timeout: 30_000 })
  await viewer.getByTestId('video-viewer-compact').click()
  await expect(screen.getByTestId('video-mini')).toBeVisible()

  // Nothing under the pointer, no focus in it: a finger sees the button
  await restAway(fixtures)
  await browser.evaluate(() => {
    ;(document.activeElement as HTMLElement | null)?.blur()
    return true
  })
  await expect
    .poll(() => drawnOpacityOf(fixtures, '[data-testid="video-back"]'))
    .toBe(1)
  await screen.getByTestId('video-back').click()
  await expect(screen.getByTestId('video-mini')).toBeHidden()
})

test('on a touch screen every search field is 16 px: iOS does not zoom into it', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const name = `Touch search ${stamp}`
  await createRoom(name, 'Search me')
  await emulateTouchScreen(fixtures)
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await expect(screen.getByTestId('composer')).toBeVisible({ timeout: 30_000 })

  const sizeOf = async (selector: string): Promise<number> =>
    parseFloat(await cssOf(fixtures, selector, 'font-size'))

  // The search of the room list
  expect(
    await sizeOf('[data-testid="sidebar-search"] input')
  ).toBeGreaterThanOrEqual(16)

  // The search of the emoji picker
  await screen.getByTestId('composer-emoji').click()
  await expect(screen.getByTestId('emoji-search')).toBeVisible()
  expect(
    await sizeOf('[data-testid="emoji-search"] input')
  ).toBeGreaterThanOrEqual(16)
  await fixtures.browser.keyboard.press('Escape')

  // The search in the room
  await screen.getByTestId('header-search').click()
  const inRoom = screen.getByPlaceholder('Search in this room')
  await expect(inRoom).toBeVisible()
  expect(
    await sizeOf('input[placeholder="Search in this room"]')
  ).toBeGreaterThanOrEqual(16)
})

test('the page reaches under the notch and the frame pads itself back with the safe areas', async fixtures => {
  const { screen, browser } = fixtures
  await signIn(fixtures)
  await expect(screen.getByTestId('nav-chat')).toBeVisible({ timeout: 30_000 })

  const viewport = await browser.evaluate(
    () =>
      document
        .querySelector('meta[name="viewport"]')
        ?.getAttribute('content') ?? ''
  )
  expect(viewport).toContain('viewport-fit=cover')
  expect(viewport).toContain('interactive-widget=resizes-content')

  // `env(safe-area-inset-*)` is 0 on the desktop: what is read is that the
  // frame asks for it, on the bottom bar (or around it) and on the app bar
  const asksFor = (around: string, side: string): Promise<boolean> =>
    browser.evaluate(
      ([css, edge]) => {
        const target = document.querySelector(css)
        if (!target) throw new Error(`nothing matches ${css}`)
        const inset = `safe-area-inset-${edge}`
        const rules: CSSStyleRule[] = []
        const collect = (list: CSSRuleList): void => {
          for (const rule of Array.from(list)) {
            if (rule instanceof CSSStyleRule && rule.cssText.includes(inset))
              rules.push(rule)
            if ('cssRules' in rule) collect((rule as CSSGroupingRule).cssRules)
          }
        }
        for (const sheet of Array.from(document.styleSheets)) {
          try {
            collect(sheet.cssRules)
          } catch {
            // A sheet of another origin
          }
        }
        const asking = Array.from(document.querySelectorAll('*')).filter(
          element =>
            (element as HTMLElement).style.cssText.includes(inset) ||
            rules.some(rule => {
              try {
                return element.matches(rule.selectorText)
              } catch {
                return false
              }
            })
        )
        return asking.some(
          element => element.contains(target) || target.contains(element)
        )
      },
      [around, side] as [string, string]
    )

  const bottomBar = 'ul:has(> li [data-testid="nav-chat"])'
  expect(await asksFor(bottomBar, 'bottom')).toBe(true)
  expect(await asksFor('header:has([data-testid="app-bar-help"])', 'top')).toBe(
    true
  )
})
