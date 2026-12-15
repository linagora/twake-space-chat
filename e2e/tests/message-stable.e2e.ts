import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import {
  alicePins,
  aliceSays,
  bobReacts,
  bobSays,
  bobSaysUndecryptable,
  createRoom
} from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

// The scroll bar of the conversation shows while it scrolls and 1.5 s after
// (Clément, 2026-11-19; reverses the timeline part of D255, updates D244):
// opening a room scrolls it to its end, so a test waits for the bar to go
const isScrolling = (): boolean =>
  document
    .querySelector('[aria-keyshortcuts="ArrowUp ArrowDown Home End"]')
    ?.hasAttribute('data-scrolling') ?? false

// The scroll bar and what it could push: its style (the runner draws the bar
// over the content, a desktop with a mouse gives it room: the style says
// what that desktop gets), the width it takes, the width left to the
// messages, and the left edge and width of each message
const bar = (): {
  isScrolling: boolean
  color: string
  kept: string
  columns: string
} => {
  const timeline = document.querySelector(
    '[aria-keyshortcuts="ArrowUp ArrowDown Home End"]'
  ) as HTMLElement
  const style = getComputedStyle(timeline)
  const columns = [
    ...document.querySelectorAll('[data-testid="message-hover"]')
  ].map(message => {
    const box = message.getBoundingClientRect()
    return `${String(Math.round(box.left))}+${String(Math.round(box.width))}`
  })
  return {
    isScrolling: timeline.hasAttribute('data-scrolling'),
    color: style.scrollbarColor,
    kept: `${style.scrollbarWidth} ${style.scrollbarGutter} ${String(timeline.offsetWidth - timeline.clientWidth)} ${String(timeline.clientWidth)}`,
    columns: [...new Set(columns)].sort().join(' ')
  }
}

// The place of every message of the screen, rounded to the pixel, and the
// scroll bar: its style (the runner draws it over the content: its style is
// read too, as a desktop with a mouse gives it room) and the width it takes
const places = (): string[] => [
  ...[
    ...document.querySelectorAll(
      '[aria-keyshortcuts="ArrowUp ArrowDown Home End"]'
    )
  ].map(timeline => {
    const style = getComputedStyle(timeline)
    // The bar keeps its place, its width and, with no scroll, its colour
    return `${style.scrollbarWidth} ${style.scrollbarGutter} ${style.scrollbarColor} ${String(timeline.offsetWidth - timeline.clientWidth)}`
  }),
  ...[...document.querySelectorAll('[data-testid="message-hover"]')].map(
    message => {
      const box = message.getBoundingClientRect()
      return `${String(Math.round(box.left))},${String(Math.round(box.top))},${String(Math.round(box.width))}x${String(Math.round(box.height))}`
    }
  )
]

test('a message never moves (the scroll bar keeps its place) when hovered or right-clicked', async ({
  app,
  browser,
  screen
}) => {
  const name = `Stable ${String(Date.now())}`
  const roomId = await createRoom(name, 'First')
  // Enough messages to scroll: the bar shows under the pointer
  for (let index = 0; index < 25; index++)
    await bobSays(roomId, `Line ${String(index)}`)
  await bobSays(roomId, 'Hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const message = screen
    .getByTestId('message-hover')
    .filter({ hasText: 'Hello' })
  await expect(message).toBeVisible({ timeout: 30_000 })
  await browser.mouse.move(0, 0)
  // The scroll to the end of the opening is over: the bar is at rest
  await expect
    .poll(() => browser.evaluate(isScrolling), { timeout: 10_000 })
    .toBe(false)
  // The bar is there, thin, its place reserved, and the list does scroll
  expect(
    await browser.evaluate(() => {
      const timeline = document.querySelector(
        '[aria-keyshortcuts="ArrowUp ArrowDown Home End"]'
      ) as HTMLElement
      const style = getComputedStyle(timeline)
      return `${style.scrollbarWidth} ${style.scrollbarGutter} ${String(timeline.scrollHeight > timeline.clientHeight)}`
    })
  ).toBe('thin stable true')
  const before = await browser.evaluate(places)

  await message.hover()
  expect(await browser.evaluate(places)).toEqual(before)

  // The runner has no right click: the event it would send
  await browser.evaluate(() => {
    document.querySelector('[data-testid="message-hover"]')?.dispatchEvent(
      new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: 300,
        clientY: 300
      })
    )
  })
  await expect(screen.getByTestId('message-forward')).toBeVisible()
  // Forward draws the « Forward2 » icon of the Figma library (D444)
  expect(
    await browser.evaluate(() =>
      document
        .querySelector('[data-testid="message-forward"] svg path')
        ?.getAttribute('d')
        ?.startsWith('M17 7.5V4.5L24 11.5')
    )
  ).toBe(true)
  expect(await browser.evaluate(places)).toEqual(before)
  await browser.keyboard.press('Escape')
})

test('the scroll bar of the conversation shows while it scrolls and goes after, in the same place: no message moves sideways', async ({
  app,
  browser,
  screen
}) => {
  const name = `Scroll bar ${String(Date.now())}`
  const roomId = await createRoom(name, 'First')
  // Enough messages to scroll
  for (let index = 0; index < 25; index++)
    await bobSays(roomId, `Line ${String(index)}`)
  await bobSays(roomId, 'Hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const message = screen
    .getByTestId('message-hover')
    .filter({ hasText: 'Hello' })
  await expect(message).toBeVisible({ timeout: 30_000 })
  await browser.mouse.move(0, 0)
  // The scroll to the end of the opening is over
  await expect
    .poll(() => browser.evaluate(isScrolling), { timeout: 10_000 })
    .toBe(false)

  // At rest: not painted, its place kept
  const atRest = await browser.evaluate(bar)
  expect(atRest.kept).toMatch(/^thin stable /)
  expect(atRest.color).not.toContain('128, 128, 128')

  // The pointer alone shows nothing
  await message.hover()
  expect(await browser.evaluate(bar)).toEqual(atRest)

  // The wheel, the pointer over the conversation: painted in the grey of the
  // theme, as wide as at rest, the messages where they were
  await browser.mouse.wheel(0, -300)
  // Read in one go with the mark: 1.5 s later the bar is gone again
  let whileScrolling = atRest
  await expect
    .poll(
      async () => {
        whileScrolling = await browser.evaluate(bar)
        return whileScrolling.isScrolling
      },
      { timeout: 5000 }
    )
    .toBe(true)
  expect(whileScrolling.color).toContain('128, 128, 128')
  expect(whileScrolling.kept).toBe(atRest.kept)
  expect(whileScrolling.columns).toBe(atRest.columns)

  // 1.5 s after the last scroll it is gone, and all is as before
  await expect
    .poll(() => browser.evaluate(isScrolling), { timeout: 10_000 })
    .toBe(false)
  expect(await browser.evaluate(bar)).toEqual(atRest)

  // A scroll made by the app shows it as well
  await browser.evaluate(() => {
    const timeline = document.querySelector(
      '[aria-keyshortcuts="ArrowUp ArrowDown Home End"]'
    )
    if (timeline) timeline.scrollTop = 0
  })
  await expect
    .poll(() => browser.evaluate(isScrolling), { timeout: 5000 })
    .toBe(true)
  await expect
    .poll(() => browser.evaluate(isScrolling), { timeout: 10_000 })
    .toBe(false)
})

test('a bubble keeps its box when hovered, with many reactions and a short text', async ({
  app,
  browser,
  screen
}) => {
  const name = `Bubble ${String(Date.now())}`
  const roomId = await createRoom(name, 'First')
  const short = await bobSays(roomId, 'Hi')
  const wide = await bobSays(roomId, 'A message with many reactions')
  for (const key of [
    '😀',
    '😮',
    '👍',
    '❤️',
    '🎉',
    '🔥',
    '👀',
    '🙏',
    '😂',
    '💯'
  ])
    await bobReacts(roomId, wide, key)
  await bobReacts(roomId, short, '👍')
  // Her own message, long enough to wrap, on the right
  const own = await aliceSays(roomId, 'Own '.repeat(80))
  await bobReacts(roomId, own, '👍')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const message = screen
    .getByTestId('message-hover')
    .filter({ hasText: 'many reactions' })
  await expect(message).toBeVisible({ timeout: 30_000 })
  const ownMessage = screen
    .getByTestId('message-hover')
    .filter({ hasText: 'Own Own' })
  await browser.mouse.move(0, 0)
  const boxes = (): string[] =>
    [...document.querySelectorAll('[data-testid="message-bubble"]')].map(
      bubble => {
        const box = bubble.getBoundingClientRect()
        return `${String(Math.round(box.left))},${String(Math.round(box.top))},${String(Math.round(box.width))}x${String(Math.round(box.height))}`
      }
    )
  // Wide, narrow and in between: the bubble is capped by the pane
  for (const width of [1280, 900, 800, 700, 560]) {
    await browser.setViewport({ width, height: 720 })
    await browser.mouse.move(0, 0)
    const before = await browser.evaluate(boxes)
    for (const hovered of [message, ownMessage]) {
      await hovered.hover()
      await expect(hovered.getByTestId('message-more')).toBeVisible()
      expect(await browser.evaluate(boxes), `${String(width)} px`).toEqual(
        before
      )
    }
  }
})

test('a bubble draws the same with or without the pointer: its shadow is never clipped', async ({
  app,
  browser,
  screen
}) => {
  const name = `Clip ${String(Date.now())}`
  const roomId = await createRoom(name, 'First')
  await bobSays(roomId, 'Shadow under the bubble')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect(
    screen.getByTestId('message-hover').filter({ hasText: 'Shadow under' })
  ).toBeVisible({ timeout: 30_000 })
  await browser.mouse.move(0, 0)
  // Without the pointer, the containment of a message clips its paint at
  // its edge plus its clip margin: the shadow of each bubble must fit in
  const clipped = await browser.evaluate(() =>
    [...document.querySelectorAll('[data-testid="message-hover"]')].flatMap(
      hover => {
        const row = hover.parentElement!
        const bubble = hover.querySelector('[data-testid="message-bubble"]')
        if (!bubble) return []
        const style = getComputedStyle(bubble)
        // « rgba(…) 0px 1px 1px 0px »: offset y, blur and spread
        const [, y = 0, blur = 0, spread = 0] = (
          style.boxShadow.match(/-?[\d.]+px/g) ?? []
        ).map(parseFloat)
        const margin =
          getComputedStyle(row).contentVisibility === 'auto'
            ? parseFloat(getComputedStyle(row).overflowClipMargin) || 0
            : Infinity
        const paintBottom =
          bubble.getBoundingClientRect().bottom + y + blur + spread
        const clipBottom = row.getBoundingClientRect().bottom + margin
        return paintBottom > clipBottom + 0.5
          ? [`${hover.textContent?.slice(0, 30) ?? ''}`]
          : []
      }
    )
  )
  expect(clipped).toEqual([])
})

test('the text of a hovered message does not move by a pixel: its containment stays, its quick reactions fit in the clip margin', async ({
  app,
  browser,
  screen
}) => {
  const name = `Contain ${String(Date.now())}`
  const roomId = await createRoom(name, 'First')
  await bobSays(roomId, 'Text that must not move')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const hovered = screen
    .getByTestId('message-hover')
    .filter({ hasText: 'Text that must not move' })
  await expect(hovered).toBeVisible({ timeout: 30_000 })
  await hovered.hover()
  await expect(screen.getByTestId('message-hover-reactions')).toBeVisible()
  // Leaving containment (`visible`) draws the message at its fractional
  // place instead of a whole pixel: the text moved by 1 px on hover
  const state = await browser.evaluate(() => {
    const reactions = document.querySelector(
      '[data-testid="message-hover-reactions"]'
    )!
    const row = reactions.closest('[data-message]')!
    const style = getComputedStyle(row)
    const shadowTop = reactions.getBoundingClientRect().top - 6
    return {
      contentVisibility: style.contentVisibility,
      fits:
        shadowTop >=
        row.getBoundingClientRect().top -
          parseFloat(style.overflowClipMargin) -
          0.5
    }
  })
  expect(state).toEqual({ contentVisibility: 'auto', fits: true })
})

test('an undecryptable pinned message with many reactions keeps its bubble and its reactions when hovered', async ({
  app,
  browser,
  screen
}) => {
  const name = `Unreadable ${String(Date.now())}`
  const roomId = await createRoom(name, 'First')
  const locked = await bobSaysUndecryptable(roomId)
  for (const key of [
    '😀',
    '😮',
    '👍',
    '❤️',
    '🎉',
    '🔥',
    '👀',
    '🙏',
    '😂',
    '💯'
  ])
    await bobReacts(roomId, locked, key)
  await alicePins(roomId, [locked])
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const message = screen
    .getByTestId('message-hover')
    .filter({ has: screen.getByTestId('undecryptable') })
  await expect(message).toBeVisible({ timeout: 30_000 })
  const boxes = (): string[] =>
    [
      ...document.querySelectorAll(
        '[data-testid="message-bubble"], [data-testid="reactions"]'
      )
    ].map(element => {
      const box = element.getBoundingClientRect()
      return `${String(Math.round(box.left))},${String(Math.round(box.top))},${String(Math.round(box.width))}x${String(Math.round(box.height))}`
    })
  for (const width of [1280, 900, 800, 700, 560]) {
    await browser.setViewport({ width, height: 720 })
    await browser.mouse.move(0, 0)
    const before = await browser.evaluate(boxes)
    await message.hover()
    await expect(message.getByTestId('message-more')).toBeVisible()
    expect(await browser.evaluate(boxes), `${String(width)} px`).toEqual(before)
  }
})

test('an undecryptable message gives a help line that fits the device', async ({
  app,
  browser,
  screen
}) => {
  const name = `Unreadable help ${String(Date.now())}`
  const roomId = await createRoom(name, 'First')
  await bobSaysUndecryptable(roomId)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  // Verify advice on an unverified device, "no key" on a verified one: never none
  await expect(screen.getByTestId('undecryptable')).toContainText(
    /Verify this device with your recovery key|No key for this message/,
    { timeout: 30_000 }
  )
})

interface Box {
  x: number
  y: number
  width: number
  height: number
}

const intersects = (a: Box, b: Box): boolean =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height

// The pill sits in the last row of the bubble, on its left, 12 px in from its
// left edge, and straddles its bottom edge: 12 px over it, 12 px under it
// (Clément, 2026-11-25; updates D746)
const expectPillOnTheFoot = (pill: Box, bubble: Box): void => {
  const bottom = bubble.y + bubble.height
  expect(Math.abs(pill.x - (bubble.x + 12))).toBeLessThanOrEqual(1)
  expect(Math.abs(pill.y - (bottom - 12))).toBeLessThanOrEqual(1)
  expect(Math.abs(pill.y + pill.height - (bottom + 12))).toBeLessThanOrEqual(1)
}

test('a reaction on an own wide message straddles the foot of the bubble on its left, beside its time: the bubble keeps its size', async ({
  app,
  browser,
  screen
}) => {
  const name = `React size ${String(Date.now())}`
  const roomId = await createRoom(name, 'First')
  const text = 'Khaled and Quentin are the new Bob and Swann'
  const own = await aliceSays(roomId, text)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const message = screen.getByTestId('message').filter({ hasText: text })
  const bubble = message.getByTestId('message-bubble')
  await expect(bubble).toBeVisible({ timeout: 30_000 })
  const before = (await bubble.boundingBox())!

  await bobReacts(roomId, own, '😂')
  await expect(message.getByTestId('reactions')).toBeVisible({
    timeout: 30_000
  })
  // The bubble keeps its bottom padding: neither taller nor wider
  const after = (await bubble.boundingBox())!
  expect(Math.abs(after.width - before.width)).toBeLessThanOrEqual(1)
  expect(Math.abs(after.height - before.height)).toBeLessThanOrEqual(1)
  const pill = (await message.getByTestId('reactions').boundingBox())!
  const time = (await bubble.getByText(/^\d{1,2}:\d{2}/).boundingBox())!
  // On the left, an own message too
  expectPillOnTheFoot(pill, after)
  // The time stays inside the bubble, in the band of the pill, uncovered
  expect(time.y + time.height).toBeLessThanOrEqual(after.y + after.height)
  expect(pill.y).toBeLessThan(time.y + time.height)
  expect(intersects(pill, time)).toBe(false)
})

test('a reaction on a short message of someone else straddles the foot of the bubble on its left and never covers its time', async ({
  app,
  browser,
  screen
}) => {
  const name = `React short ${String(Date.now())}`
  const roomId = await createRoom(name, 'First')
  const short = await bobSays(roomId, 'ok')
  await bobReacts(roomId, short, '😂')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const message = screen.getByTestId('message').filter({ hasText: 'ok' })
  await expect(message.getByTestId('reactions')).toBeVisible({
    timeout: 30_000
  })
  const bubble = message.getByTestId('message-bubble')
  const bubbleBox = (await bubble.boundingBox())!
  const pill = (await message.getByTestId('reactions').boundingBox())!
  const time = (await bubble.getByText(/^\d{1,2}:\d{2}/).boundingBox())!
  expectPillOnTheFoot(pill, bubbleBox)
  // The bubble widens, or the time goes on the line above: inside, uncovered
  expect(time.x + time.width).toBeLessThanOrEqual(bubbleBox.x + bubbleBox.width)
  expect(time.y + time.height).toBeLessThanOrEqual(
    bubbleBox.y + bubbleBox.height
  )
  expect(intersects(pill, time)).toBe(false)
})
