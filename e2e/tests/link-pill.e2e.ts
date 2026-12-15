// Clément, 2026-11-25, mockup « Liens et pseudos »:
// - choice 1-B: a web link and an e-mail address of a bubble are a pill in
//   the blue of the app, the shape of the mention pill (radius 4 px), with a
//   link icon or an envelope before the text, hidden from screen readers;
//   never underlined, the block stronger on hover; a phone number is the
//   same pill, with a phone icon;
// - choice 2-A: the name of the author is never underlined on hover, it
//   takes the blue of the app;
// - the time of a row of the room list is drawn at the size of the line
//   under the name.
// Written, not run here: the e2e suite runs at night (D616).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { type Fixtures, openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const TEXT =
  'Docs at https://twake.app/docs, or write to bob.smith@linagora.com'

/** The look of a link of the bubbles, at rest or under the pointer. */
const lookOf = async (
  browser: Fixtures['browser'],
  testId: string
): Promise<{
  decoration: string
  radius: string
  background: string
  icon: string
}> =>
  browser.evaluate((id: string) => {
    const link = document.querySelector(`[data-testid="${id}"]`)!
    const style = getComputedStyle(link)
    const first = link.firstElementChild
    const before = getComputedStyle(link, '::before')
    return {
      decoration: style.textDecorationLine,
      radius: style.borderTopLeftRadius,
      background: style.backgroundColor,
      // The icon: a first child hidden from screen readers, or a ::before
      icon:
        first?.getAttribute('aria-hidden') === 'true'
          ? first.outerHTML
          : before.content !== 'none'
            ? `${before.maskImage || before.backgroundImage}`
            : ''
    }
  }, testId)

test('a web link and an e-mail address of a bubble are blue pills with an icon, never underlined', async ({
  app,
  browser,
  screen
}) => {
  const name = `Link pill ${String(Date.now())}`
  await createRoom(name, TEXT)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  // The name of each link is its text: the icon is not read
  const web = screen.getByRole('link', { name: 'https://twake.app/docs' })
  const mail = screen.getByRole('link', { name: 'bob.smith@linagora.com' })
  await expect(web).toBeVisible({ timeout: 30_000 })
  await expect(mail).toBeVisible()

  const webAtRest = await lookOf(browser, 'message-link')
  const mailAtRest = await lookOf(browser, 'message-email')
  for (const look of [webAtRest, mailAtRest]) {
    expect(look.decoration).toBe('none')
    expect(look.radius).toBe('4px')
    expect(look.background).not.toBe('rgba(0, 0, 0, 0)')
    expect(look.icon).not.toBe('')
  }
  // An envelope for the address, another icon for the web link
  expect(mailAtRest.icon).not.toBe(webAtRest.icon)

  await web.hover()
  const webHovered = await lookOf(browser, 'message-link')
  expect(webHovered.decoration).toBe('none')
  expect(webHovered.background).not.toBe(webAtRest.background)

  await mail.hover()
  const mailHovered = await lookOf(browser, 'message-email')
  expect(mailHovered.decoration).toBe('none')
  expect(mailHovered.background).not.toBe(mailAtRest.background)
})

test('the name of the author turns blue on hover, never underlined', async ({
  app,
  browser,
  screen
}) => {
  const name = `Name hover ${String(Date.now())}`
  await createRoom(name, 'Hello from bob')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await expect(screen.getByText('Hello from bob')).toBeVisible({
    timeout: 30_000
  })
  // The name, not the round avatar (hidden from screen readers)
  await browser
    .locator('[data-testid="message-author"]:not([aria-hidden="true"])')
    .hover()

  const look = await browser.evaluate(() => {
    const button = [
      ...document.querySelectorAll('[data-testid="message-author"]')
    ].find(b => b.getAttribute('aria-hidden') !== 'true')!
    const text = button.querySelector('div') ?? button
    const [r, g, b] = getComputedStyle(text)
      .color.match(/[\d.]+/g)!
      .map(Number) as [number, number, number]
    return {
      lines: [button, text].map(e => getComputedStyle(e).textDecorationLine),
      // A blue of the theme (primary.main, .dark or .light): blue leads
      isBlue: b > r && b > g
    }
  })
  expect(look.lines).toEqual(['none', 'none'])
  expect(look.isBlue).toBe(true)
})

test('the time of a room row is drawn at the size of the line under the name', async ({
  app,
  browser,
  screen
}) => {
  const name = `Row time ${String(Date.now())}`
  await createRoom(name, 'A line under the name')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row.getByTestId('room-time')).toBeVisible({ timeout: 30_000 })

  const sizes = await browser.evaluate((roomName: string) => {
    const row = [...document.querySelectorAll('[data-testid="room-row"]')].find(
      r => r.textContent?.includes(roomName)
    )!
    const time = row.querySelector('[data-testid="room-time"]')!
    const line = row.querySelector(
      '[data-testid="room-preview"]'
    )!.parentElement!
    return {
      time: getComputedStyle(time).fontSize,
      line: getComputedStyle(line).fontSize
    }
  }, name)
  expect(sizes.time).toBe(sizes.line)
})

// Clément, 2026-11-25: a phone number of a bubble is the same pill, with a
// phone icon hidden from screen readers, never underlined.
test('a phone number of a bubble is the pill of the links, with a phone icon, never underlined', async ({
  app,
  browser,
  screen
}) => {
  const name = `Phone pill ${String(Date.now())}`
  await createRoom(name, `${TEXT}, or call +33 1 23 45 67 89`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  // The name of the link is the number: the icon is not read
  const phone = screen.getByRole('link', { name: '+33 1 23 45 67 89' })
  await expect(phone).toBeVisible({ timeout: 30_000 })

  const atRest = await lookOf(browser, 'message-phone')
  const web = await lookOf(browser, 'message-link')
  const mail = await lookOf(browser, 'message-email')
  expect(atRest.decoration).toBe('none')
  expect(atRest.radius).toBe(web.radius)
  expect(atRest.background).toBe(web.background)
  expect(atRest.icon).not.toBe('')
  // A phone icon: neither the link icon nor the envelope
  expect(atRest.icon).not.toBe(web.icon)
  expect(atRest.icon).not.toBe(mail.icon)

  await phone.hover()
  const hovered = await lookOf(browser, 'message-phone')
  expect(hovered.decoration).toBe('none')
  expect(hovered.background).not.toBe(atRest.background)
})

// Clément, 2026-11-27: a bare address wider than the bubble stays on one
// line, its end cut with « … »; the text stays whole.
test('a long bare address of a bubble stays on one line, cut at its end', async ({
  app,
  browser,
  screen
}) => {
  const name = `Long link ${String(Date.now())}`
  const url = `https://www.figma.com/design/${'6Sf5ux54xWxOjwN3j7gL78'.repeat(8)}?node-id=4521-18973`
  await createRoom(name, `See ${url} today`)
  await browser.setViewport({ width: 390, height: 844 })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const link = screen.getByRole('link', { name: url })
  await expect(link).toBeVisible({ timeout: 30_000 })

  const look = await browser.evaluate(() => {
    const link = document.querySelector<HTMLElement>(
      '[data-testid="message-link"]'
    )!
    const bubble = link.closest('[data-testid="message-bubble"]')!
    const box = link.getBoundingClientRect()
    const around = bubble.getBoundingClientRect()
    return {
      text: link.textContent,
      title: link.title,
      lines: link.getClientRects().length,
      height: box.height,
      lineHeight: parseFloat(getComputedStyle(link).lineHeight),
      inside: box.left >= around.left && box.right <= around.right,
      onScreen: around.right <= window.innerWidth,
      cut: link.scrollWidth > link.clientWidth,
      textOverflow: getComputedStyle(link).textOverflow
    }
  })
  expect(look.text).toBe(url)
  expect(look.title).toBe(url)
  expect(look.lines).toBe(1)
  expect(look.height).toBeLessThan(look.lineHeight * 1.5)
  expect(look.inside).toBe(true)
  expect(look.onScreen).toBe(true)
  expect(look.cut).toBe(true)
  expect(look.textOverflow).toBe('ellipsis')
})
