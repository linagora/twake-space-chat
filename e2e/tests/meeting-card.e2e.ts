import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobAnnouncesMeeting, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const VIDEO = 'http://127.0.0.1:8071/abc-defg-hij'
const EVENT = 'https://calendar.twake.test/calendar/events/uid-e2e'

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-allow-methods': 'GET'
}

test('a meeting announced in a room shows as its card, without its raw links', async ({
  app,
  browser,
  screen
}) => {
  const name = `Meeting card ${String(Date.now())}`
  const title = `Sprint review ${String(Date.now())}`
  const roomId = await createRoom(name, 'Hello')
  await bobAnnouncesMeeting(
    roomId,
    [
      `📅 ${title}`,
      'Thursday, November 12, 2026, 10:00 – 11:00 AM GMT+1',
      VIDEO,
      EVENT
    ].join('\n'),
    {
      uid: 'uid-e2e',
      title,
      start: '2026-11-12T09:00:00Z',
      end: '2026-11-12T10:00:00Z',
      all_day: false,
      time_zone: 'Europe/Paris',
      video_conference_url: VIDEO,
      url: EVENT,
      attendees: [
        { user_id: '@bob:localhost', name: 'Bob Martin' },
        { user_id: null, name: 'Carol Dupont' }
      ]
    }
  )
  await browser.addInitScript('delete window.SharedWorker')
  const previewed: string[] = []
  await browser.route('**/preview_url?**', route => {
    if (route.request.method === 'OPTIONS')
      return route.fulfill({ status: 204, headers: cors })
    previewed.push(new URL(route.request.url).searchParams.get('url') ?? '')
    return route.fulfill({
      status: 200,
      headers: cors,
      json: { 'og:title': 'Twake Calendar' }
    })
  })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const message = screen.getByTestId('message').filter({ hasText: title })
  const card = message.getByTestId('meeting-card')
  await expect(card).toBeVisible({ timeout: 30_000 })
  await expect(card.getByText(/^Thursday, Nov 12 · /)).toBeVisible()
  await expect(card.getByText(/^Thursday, Nov 12 · /)).not.toContainText(
    /2026|UTC|GMT/
  )
  await expect(card.getByText(/(?:UTC|GMT)(?:[+\-−]\d+)?\)?$/)).toBeVisible()
  await expect(card.getByText('Nov', { exact: true })).toBeVisible()
  await expect(card.getByText('12', { exact: true })).toBeVisible()
  await expect(card.getByRole('link', { name: 'Join' })).toHaveAttribute(
    'href',
    VIDEO
  )
  await expect(card.getByRole('button', { name: 'Copy link' })).toBeVisible()
  const join = (await card.getByRole('link', { name: 'Join' }).boundingBox())!
  const copy = (await card
    .getByRole('button', { name: 'Copy link' })
    .boundingBox())!
  const joinMiddle = join.y + join.height / 2
  expect(joinMiddle).toBeGreaterThan(copy.y)
  expect(joinMiddle).toBeLessThan(copy.y + copy.height)
  const label = await browser.evaluate((href: string) => {
    const link = document.querySelector<HTMLElement>(
      `[data-testid="meeting-card"] a[href="${href}"]`
    )
    if (!link) return null
    const walker = document.createTreeWalker(link, NodeFilter.SHOW_TEXT)
    let lines = 0
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent?.trim()) continue
      const range = document.createRange()
      range.selectNodeContents(node)
      lines = Math.max(lines, range.getClientRects().length)
    }
    return { lines, cut: link.scrollWidth > link.clientWidth }
  }, VIDEO)
  expect(label).toEqual({ lines: 1, cut: false })
  await expect(
    card.getByRole('link', { name: 'See in your Calendar' })
  ).toHaveAttribute('href', EVENT)
  await expect(card.getByText('2 participants', { exact: true })).toBeVisible()
  await expect(card.getByText('CD', { exact: true })).toBeVisible()
  await expect(card.getByRole('button', { name: 'Yes' })).toHaveCount(0)
  await expect(card.getByRole('button', { name: 'No' })).toHaveCount(0)

  await expect(message).not.toContainText('📅')
  await expect(message).not.toContainText(EVENT)
  await expect(message.getByTestId('link-preview')).toHaveCount(0)
  expect(previewed).toEqual([])
  await expectNoAxeViolations(browser)
})

test('a meeting card is drawn flat, with the orange date icon and the primary Calendar link', async ({
  app,
  browser,
  screen
}) => {
  const name = `Meeting flat ${String(Date.now())}`
  const title = `Design sync ${String(Date.now())}`
  const roomId = await createRoom(name, 'Hello')
  await bobAnnouncesMeeting(
    roomId,
    [
      `📅 ${title}`,
      'Thursday, November 12, 2026, 10:00 – 11:00 AM',
      EVENT
    ].join('\n'),
    {
      uid: 'uid-flat',
      title,
      start: '2026-11-12T09:00:00Z',
      end: '2026-11-12T10:00:00Z',
      all_day: false,
      time_zone: 'Europe/Paris',
      video_conference_url: null,
      url: EVENT,
      attendees: []
    }
  )
  await browser.addInitScript('delete window.SharedWorker')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const message = screen.getByTestId('message').filter({ hasText: title })
  const card = message.getByTestId('meeting-card')
  await expect(card).toBeVisible({ timeout: 30_000 })

  const bubble = message.getByTestId('message-bubble')
  await expect(bubble).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(bubble).toHaveCSS('box-shadow', 'none')
  await expect(message.getByTestId('bubble-tail')).toHaveCount(0)
  await expect(card).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')

  await expect(card.getByText('Nov', { exact: true })).toHaveCSS(
    'color',
    'rgb(255, 255, 255)'
  )
  const month = (await card.getByText('Nov', { exact: true }).boundingBox())!
  const day = (await card.getByText('12', { exact: true }).boundingBox())!
  expect(day.y).toBeGreaterThan(month.y)
  const band = await card
    .getByText('Nov', { exact: true })
    .evaluate(element => {
      for (
        let node: HTMLElement | null = element;
        node;
        node = node.parentElement
      ) {
        const { backgroundColor } = getComputedStyle(node)
        if (backgroundColor !== 'rgba(0, 0, 0, 0)') return backgroundColor
      }
      return null
    })
  const warning = await browser.evaluate(() => {
    const span = document.createElement('span')
    span.style.color = 'var(--twake-palette-warning-main)'
    document.body.append(span)
    const resolved = getComputedStyle(span).color
    span.remove()
    return resolved
  })
  const channels = (colour: string | null): number[] =>
    (colour?.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number)
  expect(warning).not.toBe('')
  expect(channels(band)).toEqual(channels(warning))

  const link = card.getByRole('link', { name: 'See in your Calendar' })
  await expect(link).toHaveAttribute('href', EVENT)
  const colours = await link.evaluate(element => ({
    link: getComputedStyle(element).color,
    primary: getComputedStyle(document.documentElement).getPropertyValue(
      '--twake-palette-primary-main'
    )
  }))
  expect(colours.primary).not.toBe('')
  const probe = await browser.evaluate((value: string) => {
    const span = document.createElement('span')
    span.style.color = value
    document.body.append(span)
    const resolved = getComputedStyle(span).color
    span.remove()
    return resolved
  }, colours.primary)
  expect(colours.link).toBe(probe)

  await expectNoAxeViolations(browser)
})
