// The header of a room floats (design team, feedback room, 2026-12-09, « like
// WhatsApp »): the messages that scroll under it fade out (Swann's mockup,
// 2026-12-11, softened 2026-12-13): no blur layer, the list has a mask that
// fades progressively behind the header; the title zone has no background (no pill, a text shadow
// keeps it readable); its actions and the pinned messages are translucent
// glass (a blur behind them) in place of the banner; below the md breakpoint
// just a pin button in the group. Written for the nightly run (D616).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { cssOf, openRoom, signIn, type Fixtures } from './flows'
import { alicePins, aliceSays, bobSays, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the messages fade out under the header with no blur layer, the title has no pill, the pills are glass, the pinned pill sits in its line and opens the pins', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Floating header ${stamp}`
  const roomId = await createRoom(name, `hello ${stamp}`)
  const pinned = await bobSays(roomId, `the agenda ${stamp}\nsecond line`)
  await alicePins(roomId, [pinned])
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const header = screen.getByTestId('pane-header')
  const chip = header.getByTestId('pinned-chip')
  await expect(chip).toContainText(`the agenda ${stamp}`, { timeout: 30_000 })
  await expect(chip).not.toContainText('second line')
  // No banner under the header any more
  await expect(screen.getByTestId('pinned-banner')).toHaveCount(0)

  // No solid band, no border
  expect(
    await cssOf(
      { browser },
      '[data-testid="pane-header"]',
      'border-bottom-style'
    )
  ).not.toBe('solid')

  // No blur layer under the header any more: the list fades instead, its mask
  // starting transparent at the top edge
  await expect(screen.getByTestId('title-blur')).toHaveCount(0)
  await expect(screen.getByTestId('floating-blur')).toHaveCount(0)
  await expect(screen.getByTestId('floating-blur-layer')).toHaveCount(0)
  // The messages fade progressively behind the header (Swann, 2026-12-13):
  // fully hidden from 40 px above its foot, a little visible at -24 and -8 px,
  // opaque 8 px below it
  const mask = await cssOf(
    { browser },
    '[data-testid="timeline"]',
    'mask-image'
  )
  const footOfHeader = await browser.evaluate(() => {
    const bar = document.querySelector('[data-testid="pane-header"]')
    const list = document.querySelector('[data-testid="timeline"]')
    if (!bar || !list) return 0
    return bar.getBoundingClientRect().bottom - list.getBoundingClientRect().top
  })
  const stops = maskStopsOf(mask)
  expect(stops).toHaveLength(5)
  const offsets = [-40, -24, -8, 8]
  const alphas = [0, 0.05, 0.15, 1]
  expect(stops[0]).toEqual([0, 0])
  offsets.forEach((offset, index) => {
    const [at, alpha] = stops[index + 1]!
    expect(Math.abs(at - (footOfHeader + offset))).toBeLessThanOrEqual(2)
    expect(Math.abs(alpha - alphas[index]!)).toBeLessThanOrEqual(0.01)
  })
  // The two pills are glass: translucent, with a blur behind them
  for (const selector of [
    '[data-testid="header-actions"]',
    '[data-testid="pinned-chip"]'
  ]) {
    expect(
      alphaOf(await cssOf({ browser }, selector, 'background-color'))
    ).toBeLessThan(1)
    expect(await cssOf({ browser }, selector, 'backdrop-filter')).toContain(
      'blur('
    )
    // No border; the shadow starts with a 1px ring (designer, 2026-12-14)
    expect(await cssOf({ browser }, selector, 'border-top-width')).toBe('0px')
    expect(await cssOf({ browser }, selector, 'box-shadow')).toMatch(
      /0px 0px 0px 1px/
    )
  }
  // The title has no pill: no background up to the bar, a text shadow
  expect(await titleZone({ browser })).toEqual({
    hasBackground: false,
    hasShadow: true
  })
  // Well left of the actions pill on a wide screen
  const { actions, title } = await headerBoxes({ browser })
  expect(title!.x + title!.width).toBeLessThan(actions!.x - 100)

  // The actions are one rounded group
  const group = screen.getByTestId('header-actions')
  await expect(group.getByTestId('start-call')).toBeVisible()
  await expect(group.getByTestId('header-search')).toBeVisible()
  await expect(group.getByTestId('header-more')).toBeVisible()

  await chip.click()
  await expect(screen.getByTestId('pinned-view-item')).toHaveCount(1)
  await expectNoAxeViolations(browser)
})

test('below the md breakpoint a pin button in the actions opens the pins, with no preview text', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Floating header phone ${stamp}`
  const roomId = await createRoom(name, `hello ${stamp}`)
  const pinned = await aliceSays(roomId, `the agenda ${stamp}`)
  await alicePins(roomId, [pinned])
  await browser.setViewport({ width: 390, height: 844 })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const button = screen
    .getByTestId('header-actions')
    .getByTestId('pinned-button')
  await expect(button).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('pane-header')).not.toContainText(
    `the agenda ${stamp}`
  )
  await button.click()
  await expect(screen.getByTestId('pinned-view-item')).toHaveCount(1)
  await expectNoAxeViolations(browser)
  await browser.setViewport({ width: 1280, height: 720 })
})

type Box = { x: number; y: number; width: number; height: number }

/** The boxes a user sees in the header of the room, by what they are. */
async function headerBoxes({ browser }: Pick<Fixtures, 'browser'>) {
  return browser.evaluate(() => {
    const rect = (node: Element | null) => {
      if (!node) return null
      const { x, y, width, height } = node.getBoundingClientRect()
      return { x, y, width, height }
    }
    const header = document.querySelector('[data-testid="pane-header"]')
    const chip = header?.querySelector('[data-testid="pinned-chip"]') ?? null
    return {
      chip: rect(chip),
      // The text of the pill: its span, between the icon and the counter
      text: rect(chip?.querySelector('span') ?? null),
      title: rect(header?.querySelector('h1') ?? null),
      avatar: rect(header?.querySelector('.MuiAvatar-root') ?? null),
      actions: rect(
        header?.querySelector('[data-testid="header-actions"]') ?? null
      )
    }
  })
}

/** The alpha of a computed `rgb()` / `rgba()` colour. */
function alphaOf(color: string): number {
  const parts = /rgba?\(([^)]+)\)/.exec(color)?.[1]?.split(/[,/\s]+/)
  const alpha = parts?.[3]
  return alpha === undefined ? (parts ? 1 : 0) : Number(alpha)
}

/** Whether a box between the name and the bar paints a background, and
 * whether the name or its zone casts a text shadow. */
async function titleZone({ browser }: Pick<Fixtures, 'browser'>) {
  return browser.evaluate(() => {
    const bar = document.querySelector('[data-testid="pane-header"]')
    const name = bar?.querySelector('h1') ?? null
    let hasBackground = false
    let hasShadow = false
    for (let node = name; node && node !== bar; node = node.parentElement) {
      const style = getComputedStyle(node)
      if (node !== name && style.backgroundColor !== 'rgba(0, 0, 0, 0)')
        hasBackground = true
      if (style.textShadow && style.textShadow !== 'none') hasShadow = true
    }
    return { hasBackground, hasShadow }
  })
}

/** The box of the first element a selector finds. */
async function boxOf({ browser }: Pick<Fixtures, 'browser'>, selector: string) {
  return browser.evaluate((query: string) => {
    const node = document.querySelector(query)
    if (!node) return null
    const { x, y, width, height } = node.getBoundingClientRect()
    return { x, y, width, height }
  }, selector)
}

/** Two boxes that share some area. */
function overlap(a: Box, b: Box): boolean {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  )
}

/** One box lies inside another (a pixel of slack for rounding). */
function inside(inner: Box, outer: Box): boolean {
  return (
    inner.x >= outer.x - 1 &&
    inner.y >= outer.y - 1 &&
    inner.x + inner.width <= outer.x + outer.width + 1 &&
    inner.y + inner.height <= outer.y + outer.height + 1
  )
}

for (const width of [1440, 1024]) {
  test(`a pin with a very long first line keeps its pill on one line, its text inside it, at ${String(width)} px`, async ({
    app,
    browser,
    screen
  }) => {
    const stamp = String(Date.now())
    const name = `Floating header long pin ${stamp}`
    const roomId = await createRoom(name, `hello ${stamp}`)
    const long = `${stamp} ${'agenda '.repeat(45)}`.slice(0, 300)
    const pinned = await bobSays(roomId, `${long}\nsecond line`)
    await alicePins(roomId, [pinned])
    await browser.setViewport({ width, height: 800 })
    await signIn({ app, browser, screen })
    await openRoom({ screen }, name)

    const chip = screen.getByTestId('pane-header').getByTestId('pinned-chip')
    await expect(chip).toContainText(stamp, { timeout: 30_000 })

    const { chip: pill, text } = await headerBoxes({ browser })
    expect(pill!.height).toBeLessThanOrEqual(44)
    expect(text!.height).toBeLessThanOrEqual(pill!.height)
    expect(inside(text!, pill!)).toBe(true)
    await expectNoAxeViolations(browser)
    await browser.setViewport({ width: 1280, height: 720 })
  })
}

test('at 800 px with the room list and three pins, the title keeps 96 px and nothing overlaps', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Floating header narrow ${stamp}`
  const roomId = await createRoom(name, `hello ${stamp}`)
  const pins = [
    await bobSays(roomId, `first pin ${stamp}`),
    await bobSays(roomId, `second pin ${stamp}`),
    await bobSays(roomId, `third pin ${stamp}`)
  ]
  await alicePins(roomId, pins)
  await browser.setViewport({ width: 800, height: 800 })
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({
    timeout: 30_000
  })
  await openRoom({ screen }, name)
  await expect(
    screen.getByTestId('pane-header').getByTestId('pinned-chip')
  ).toBeVisible({ timeout: 30_000 })
  // The room list stays beside the room
  await expect(screen.getByTestId('room-list')).toBeVisible()

  const { chip, title, avatar } = await headerBoxes({ browser })
  expect(title!.width).toBeGreaterThanOrEqual(96)
  expect(overlap(title!, chip!)).toBe(false)
  expect(overlap(chip!, avatar!)).toBe(false)
  await expectNoAxeViolations(browser)
  await browser.setViewport({ width: 1280, height: 720 })
})

test('a very long room name and a very long pin at 1024 px: title, pill and actions do not overlap', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Floating header ${stamp} ${'a very long room name '.repeat(5)}`
    .slice(0, 100)
    .trim()
  const roomId = await createRoom(name, `hello ${stamp}`)
  const pinned = await bobSays(
    roomId,
    `${stamp} ${'agenda '.repeat(45)}`.slice(0, 300)
  )
  await alicePins(roomId, [pinned])
  await browser.setViewport({ width: 1024, height: 800 })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect(
    screen.getByTestId('pane-header').getByTestId('pinned-chip')
  ).toContainText(stamp, { timeout: 30_000 })

  const { title, chip, actions } = await headerBoxes({ browser })
  expect(overlap(title!, chip!)).toBe(false)
  expect(overlap(title!, actions!)).toBe(false)
  expect(overlap(chip!, actions!)).toBe(false)
  await expectNoAxeViolations(browser)
  await browser.setViewport({ width: 1280, height: 720 })
})

/**
 * The stops of a computed top mask as [px from the top, alpha], tolerant of
 * spacing and of the notation of the colours; the stops of the bottom fade
 * (`calc(100% - …)`, none) are left out.
 */
function maskStopsOf(mask: string): [number, number][] {
  const inner = /^linear-gradient\((.*)\)$/s.exec(mask.trim())?.[1] ?? ''
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < inner.length; i += 1) {
    if (inner[i] === '(') depth += 1
    else if (inner[i] === ')') depth -= 1
    else if (inner[i] === ',' && depth === 0) {
      parts.push(inner.slice(start, i).trim())
      start = i + 1
    }
  }
  parts.push(inner.slice(start).trim())
  const stops: [number, number][] = []
  for (const part of parts) {
    const match = /^(.*?)\s+(-?[\d.]+)(?:px)?$/s.exec(part)
    if (!match) continue
    const colour = match[1]!.toLowerCase()
    const fn = /^rgba?\(([^)]*)\)$/.exec(colour)
    const fourth = fn?.[1]?.trim().split(/[\s,/]+/)[3]
    const alpha =
      colour === 'transparent'
        ? 0
        : fourth === undefined
          ? 1
          : fourth.endsWith('%')
            ? parseFloat(fourth) / 100
            : parseFloat(fourth)
    stops.push([parseFloat(match[2]!), alpha])
  }
  return stops
}
