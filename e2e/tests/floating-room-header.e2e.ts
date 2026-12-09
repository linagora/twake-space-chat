// The header of a room floats (design team, feedback room, 2026-12-09, « like
// WhatsApp »): a progressive blur over the whole line blurs the
// messages that scroll under it, strongest at the top of the line and fading
// to sharp below the header (five masked layers); the list has no mask (D913); the title zone has no background (no pill, a text shadow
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

test('the whole line under the header is blurred more and more towards the top in five layers, the list has no mask under it, the title has no pill, the pills are glass, the pinned pill sits in its line and opens the pins', async fixtures => {
  const { screen, browser } = fixtures
  const stamp = String(Date.now())
  const name = `Floating header ${stamp}`
  const roomId = await createRoom(name, `hello ${stamp}`)
  const pinned = await bobSays(roomId, `the agenda ${stamp}\nsecond line`)
  await alicePins(roomId, [pinned])
  await signIn(fixtures)
  await openRoom(fixtures, name)

  const header = screen.getByTestId('pane-header')
  const chip = header.getByTestId('pinned-chip')
  await expect(chip).toContainText(`the agenda ${stamp}`, { timeout: 30_000 })
  await expect(chip).not.toContainText('second line')
  // No banner under the header any more
  await expect(screen.getByTestId('pinned-banner')).toHaveCount(0)

  // No solid band, no border; the list carries no mask (D913)
  expect(
    await cssOf(fixtures, '[data-testid="pane-header"]', 'border-bottom-style')
  ).not.toBe('solid')
  const mask = await cssOf(fixtures, '[data-testid="timeline"]', 'mask-image')
  expect(mask === '' || mask === 'none').toBe(true)

  // The blur is the whole line (no veil behind the title alone): full width
  // of the conversation, reaching below the header, five layers whose blur
  // grows, each masked from the top down to transparent
  await expect(screen.getByTestId('title-blur')).toHaveCount(0)
  const blur = '[data-testid="floating-blur"]'
  await expect(screen.getByTestId('floating-blur')).toHaveCount(1)
  expect(await cssOf(fixtures, blur, 'pointer-events')).toBe('none')
  const blurBox = await boxOf(fixtures, blur)
  const barBox = await boxOf(fixtures, '[data-testid="pane-header"]')
  const paneBox = await boxOf(fixtures, '[data-testid="floating-top"]')
  const actionsBox = await boxOf(fixtures, '[data-testid="header-actions"]')
  expect(Math.abs(blurBox!.width - paneBox!.width)).toBeLessThanOrEqual(1)
  expect(blurBox!.x + blurBox!.width).toBeGreaterThanOrEqual(
    actionsBox!.x + actionsBox!.width
  )
  expect(blurBox!.y + blurBox!.height).toBeGreaterThan(
    barBox!.y + barBox!.height
  )
  const layers = '[data-testid="floating-blur-layer"]'
  await expect(screen.getByTestId('floating-blur-layer')).toHaveCount(5)
  const radii = await browser.evaluate((query: string) => {
    return [...document.querySelectorAll(query)].map(node => {
      const style = getComputedStyle(node)
      const filter = style.backdropFilter || style.webkitBackdropFilter
      return {
        radius: Number(/blur\(([\d.]+)px/.exec(filter)?.[1] ?? NaN),
        mask: style.maskImage || style.webkitMaskImage
      }
    })
  }, layers)
  expect(radii).toHaveLength(5)
  radii.slice(1).forEach((layer, index) => {
    expect(layer.radius).toBeGreaterThan(radii[index]!.radius)
  })
  expect(radii[4]!.radius).toBeGreaterThanOrEqual(12)
  for (const layer of radii) {
    expect(layer.mask).toContain('linear-gradient')
    expect(layer.mask).toContain('rgba(0, 0, 0, 0)')
  }

  // The two pills are glass: translucent, with a blur behind them
  for (const selector of [
    '[data-testid="header-actions"]',
    '[data-testid="pinned-chip"]'
  ]) {
    expect(
      alphaOf(await cssOf(fixtures, selector, 'background-color'))
    ).toBeLessThan(1)
    expect(await cssOf(fixtures, selector, 'backdrop-filter')).toContain(
      'blur('
    )
  }
  // The title has no pill: no background up to the bar, a text shadow
  expect(await titleZone(fixtures)).toEqual({
    hasBackground: false,
    hasShadow: true
  })
  // Well left of the actions pill on a wide screen
  const { actions, title } = await headerBoxes(fixtures)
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

test('below the md breakpoint a pin button in the actions opens the pins, with no preview text', async fixtures => {
  const { screen, browser } = fixtures
  const stamp = String(Date.now())
  const name = `Floating header phone ${stamp}`
  const roomId = await createRoom(name, `hello ${stamp}`)
  const pinned = await aliceSays(roomId, `the agenda ${stamp}`)
  await alicePins(roomId, [pinned])
  await browser.setViewport({ width: 390, height: 844 })
  await signIn(fixtures)
  await openRoom(fixtures, name)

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
async function headerBoxes({ browser }: Fixtures) {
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
async function titleZone({ browser }: Fixtures) {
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
async function boxOf({ browser }: Fixtures, selector: string) {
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
  test(`a pin with a very long first line keeps its pill on one line, its text inside it, at ${String(width)} px`, async fixtures => {
    const { screen, browser } = fixtures
    const stamp = String(Date.now())
    const name = `Floating header long pin ${stamp}`
    const roomId = await createRoom(name, `hello ${stamp}`)
    const long = `${stamp} ${'agenda '.repeat(45)}`.slice(0, 300)
    const pinned = await bobSays(roomId, `${long}\nsecond line`)
    await alicePins(roomId, [pinned])
    await browser.setViewport({ width, height: 800 })
    await signIn(fixtures)
    await openRoom(fixtures, name)

    const chip = screen.getByTestId('pane-header').getByTestId('pinned-chip')
    await expect(chip).toContainText(stamp, { timeout: 30_000 })

    const { chip: pill, text } = await headerBoxes(fixtures)
    expect(pill!.height).toBeLessThanOrEqual(44)
    expect(text!.height).toBeLessThanOrEqual(pill!.height)
    expect(inside(text!, pill!)).toBe(true)
    await expectNoAxeViolations(browser)
    await browser.setViewport({ width: 1280, height: 720 })
  })
}

test('at 800 px with the room list and three pins, the title keeps 96 px and nothing overlaps', async fixtures => {
  const { screen, browser } = fixtures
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
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({
    timeout: 30_000
  })
  await openRoom(fixtures, name)
  await expect(
    screen.getByTestId('pane-header').getByTestId('pinned-chip')
  ).toBeVisible({ timeout: 30_000 })
  // The room list stays beside the room
  await expect(screen.getByTestId('room-list')).toBeVisible()

  const { chip, title, avatar } = await headerBoxes(fixtures)
  expect(title!.width).toBeGreaterThanOrEqual(96)
  expect(overlap(title!, chip!)).toBe(false)
  expect(overlap(chip!, avatar!)).toBe(false)
  await expectNoAxeViolations(browser)
  await browser.setViewport({ width: 1280, height: 720 })
})

test('a very long room name and a very long pin at 1024 px: title, pill and actions do not overlap', async fixtures => {
  const { screen, browser } = fixtures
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
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await expect(
    screen.getByTestId('pane-header').getByTestId('pinned-chip')
  ).toContainText(stamp, { timeout: 30_000 })

  const { title, chip, actions } = await headerBoxes(fixtures)
  expect(overlap(title!, chip!)).toBe(false)
  expect(overlap(title!, actions!)).toBe(false)
  expect(overlap(chip!, actions!)).toBe(false)
  await expectNoAxeViolations(browser)
  await browser.setViewport({ width: 1280, height: 720 })
})
