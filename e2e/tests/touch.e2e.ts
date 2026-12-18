import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { cssOf, openRoom, signIn, startCall } from './flows'
import { createRoom } from './rooms'
import {
  asksForSafeArea,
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

const MESSAGE = '[data-testid="message-hover"]'

test('on a touch screen a long press on a message opens its actions where the finger is', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Touch press ${stamp}`
  const text = `Hold me down, a message long enough to be pressed far from its menu ${stamp}`
  await createRoom(name, text)
  await emulateTouchScreen({ browser })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect(screen.getByText(text)).toBeVisible({ timeout: 30_000 })

  const box = await screen.getByText(text).boundingBox()
  if (!box) throw new Error('the message is not on screen')
  const finger = { x: Math.round(box.x + 12), y: Math.round(box.y + 8) }
  await longPress({ browser }, MESSAGE, finger)

  const menu = screen.getByRole('menu', { name: 'Message actions' })
  await expect(menu).toBeVisible()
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
  await expect(menu).toBeVisible()
  const openOnes = '[data-message][data-menu-open="true"]'
  expect(
    await browser.evaluate(
      css => document.querySelectorAll(css).length,
      openOnes
    )
  ).toBe(1)
  await browser.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  expect(
    await browser.evaluate(
      css => document.querySelectorAll(css).length,
      openOnes
    )
  ).toBe(0)
})

test('on a touch screen a message under the finger keeps its toolbar hidden: the menu is a long press away', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Touch toolbar ${stamp}`
  const text = `No hover here ${stamp}`
  await createRoom(name, text)
  await emulateTouchScreen({ browser })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect(screen.getByText(text)).toBeVisible({ timeout: 30_000 })

  await screen.getByText(text).click()
  await restOn({ app, browser, screen }, MESSAGE)
  expect(
    await drawnOpacityOf(
      { browser },
      `${MESSAGE} [data-testid="message-reply-quick"]`
    )
  ).toBe(0)
  expect(
    await drawnOpacityOf({ browser }, `${MESSAGE} [data-testid="message-more"]`)
  ).toBe(0)
})

test('with a mouse the toolbar of a message still shows on hover', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Mouse toolbar ${stamp}`
  const text = `Hover me ${stamp}`
  await createRoom(name, text)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect(screen.getByText(text)).toBeVisible({ timeout: 30_000 })

  await restOn({ app, browser, screen }, MESSAGE)
  await expect
    .poll(() =>
      drawnOpacityOf({ browser }, `${MESSAGE} [data-testid="message-more"]`)
    )
    .toBe(1)
})

test('on a touch screen a tap leaves no hover look on the send button, the bottom bar, the chips and the rooms', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Touch sticky ${stamp}`
  await createRoom(name, `Sticky hover ${stamp}`)
  await emulateTouchScreen({ browser })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect(screen.getByTestId('composer')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('composer-input').fill('Draft')
  await expect(screen.getByTestId('composer-send')).toBeVisible()

  const controls = [
    '[data-testid="composer-send"]',
    '[data-testid="nav-contacts"]',
    '[data-testid="nav-chat"]',
    '[data-testid="open-settings"]',
    '[data-testid^="filter-"][aria-pressed="true"]',
    '[data-testid^="filter-"][aria-pressed="false"]',
    '[data-testid="room-row"][aria-current="page"]',
    '[data-testid="room-row"]:not([aria-current="page"])'
  ]
  const stuck: string[] = []
  for (const control of controls) {
    await restAway({ browser })
    const atRest = await lookOf({ browser }, control)
    await restOn({ app, browser, screen }, control)
    const tapped = await lookOf({ browser }, control)
    if (JSON.stringify(tapped) !== JSON.stringify(atRest)) stuck.push(control)
  }
  expect(stuck).toEqual([])
})

test('on a touch screen the microphone and the camera show their state right after a tap', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const roomId = await createRoom(`Touch call ${stamp}`, 'Tap the mic')
  await emulateTouchScreen({ browser })
  await signIn({ app, browser, screen })
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)
  await startCall({ screen })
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
    await button.click()
    await expect(button).not.toHaveAttribute('aria-pressed', before ?? '', {
      timeout: 15_000
    })
    const tapped = await cssOf(
      { browser },
      `[data-testid="${control}"]`,
      'background-color'
    )
    await restAway({ browser })
    const atRest = await cssOf(
      { browser },
      `[data-testid="${control}"]`,
      'background-color'
    )
    expect(tapped).toBe(atRest)
  }

  await screen.getByTestId('leave-call').click()
  await expect(screen.getByTestId('call-stage')).toHaveCount(0)
})

test('on a touch screen the mini player shows its close button without a hover', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Touch mini ${stamp}`
  await createRoom(name, 'A clip to fold')
  await emulateTouchScreen({ browser })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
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

  await restAway({ browser })
  await browser.evaluate(() => {
    ;(document.activeElement as HTMLElement | null)?.blur()
    return true
  })
  await expect
    .poll(() => drawnOpacityOf({ browser }, '[data-testid="video-back"]'))
    .toBe(1)
  await screen.getByTestId('video-back').click()
  await expect(screen.getByTestId('video-mini')).toBeHidden()
})

test('on a touch screen every search field is 16 px: iOS does not zoom into it', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Touch search ${stamp}`
  await createRoom(name, 'Search me')
  await emulateTouchScreen({ browser })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect(screen.getByTestId('composer')).toBeVisible({ timeout: 30_000 })

  const sizeOf = async (selector: string): Promise<number> =>
    parseFloat(await cssOf({ browser }, selector, 'font-size'))

  expect(
    await sizeOf('[data-testid="sidebar-search"] input')
  ).toBeGreaterThanOrEqual(16)

  await screen.getByTestId('composer-emoji').click()
  await expect(screen.getByTestId('emoji-search')).toBeVisible()
  expect(
    await sizeOf('[data-testid="emoji-search"] input')
  ).toBeGreaterThanOrEqual(16)
  await browser.keyboard.press('Escape')

  await screen.getByTestId('header-search').click()
  const inRoom = screen.getByPlaceholder('Search in this room')
  await expect(inRoom).toBeVisible()
  expect(
    await sizeOf('input[placeholder="Search in this room"]')
  ).toBeGreaterThanOrEqual(16)
})

test('the page reaches under the notch and the frame pads itself back with the safe areas', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('nav-chat')).toBeVisible({ timeout: 30_000 })

  const viewport = await browser.evaluate(
    () =>
      document
        .querySelector('meta[name="viewport"]')
        ?.getAttribute('content') ?? ''
  )
  expect(viewport).toContain('viewport-fit=cover')
  expect(viewport).toContain('interactive-widget=resizes-content')

  const bottomBar = 'ul:has(> li [data-testid="nav-chat"])'
  expect(await asksForSafeArea({ browser }, bottomBar, 'bottom')).toBe(true)
  expect(
    await asksForSafeArea(
      { browser },
      'header:has([data-testid="app-bar-help"])',
      'top'
    )
  ).toBe(true)
})

test('in a room on a phone, where the bottom bar is gone, the composer keeps clear of the home indicator', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Touch inset ${stamp}`
  await browser.setViewport({ width: 360, height: 700 })
  await createRoom(name, `Inset ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect(screen.getByTestId('composer')).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('nav-chat')).toBeHidden()

  expect(
    await asksForSafeArea({ browser }, '[data-testid="composer"]', 'bottom')
  ).toBe(true)
})
