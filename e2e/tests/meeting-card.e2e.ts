// A meeting of Twake Calendar announced in a room (D769, updates D672): the
// text every client reads, and the meeting under `app.twake.chat.meeting`,
// drawn by Twake Chat as a card (Figma « Calendar / Event Invitation Card »)
// in place of its raw text and of the preview of its links. The stack has no
// form of Calendar to fill: Bob sends the message as « Schedule a meeting »
// does, through the API. Its links are on the Meet of the stack (its
// well-known, `http://127.0.0.1:8071`) and on the Calendar of the app
// (`TWAKE_CALENDAR_URL` of e2e.config.ts).
// Meeting card v2 (Clément, 2026-11-20): the card shows who is invited, as
// avatars and « N participants ». The key names them by their Matrix id and
// their name, never their address (orchestrator, 2026-11-20). Its « Yes » /
// « No », for a reader whose Matrix id is among them, open the event in
// Twake Calendar (cozy-stack intent `OPEN io.cozy.calendar.events`): the
// stack has neither a cozy-stack nor a Calendar, so they are not testable
// here, and not faked (a stand-in for OPEN, as schedule-meeting.e2e routes
// one for CREATE, would only test the stand-in); the unit specs cover them
// (src/ui/MessageItem.meetingAnswer.spec.tsx).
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
      // Bob, the organizer, by his Matrix id; Carol, whom the address book
      // of the sender did not know, by her name: the reader is not invited
      attendees: [
        { user_id: '@bob:localhost', name: 'Bob Martin' },
        { user_id: null, name: 'Carol Dupont' }
      ]
    }
  )
  // The client in the page, as where there is no shared worker (D19): the
  // routes of the page do not see the requests of a shared worker
  await browser.addInitScript('delete window.SharedWorker')
  // The Synapse of the stack has previews off: any asked is answered here,
  // and none must be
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
  // Design « B modified »: one short line « day · hours », no year, the
  // zone of the reader on its own line; no visible « When »
  await expect(card.getByText(/^Thursday, Nov 12 · /)).toBeVisible()
  await expect(card.getByText(/^Thursday, Nov 12 · /)).not.toContainText(
    /2026|UTC|GMT/
  )
  await expect(card.getByText(/(?:UTC|GMT)(?:[+\-−]\d+)?\)?$/)).toBeVisible()
  // The tile: the month and the day, each its own words
  await expect(card.getByText('Nov', { exact: true })).toBeVisible()
  await expect(card.getByText('12', { exact: true })).toBeVisible()
  await expect(card.getByRole('link', { name: 'Join' })).toHaveAttribute(
    'href',
    VIDEO
  )
  await expect(card.getByRole('button', { name: 'Copy link' })).toBeVisible()
  // The join and its copy on one row, the label of the join on one line,
  // never cut (design feedback 2026-10-27: one line, one or two words)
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
    // A text that wraps has one box per line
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
  // Who is invited: their count and an avatar each; Carol, without a
  // Matrix id, by the initials of her name (Bob is drawn as the app knows
  // him, which the stack decides: not asserted here)
  await expect(card.getByText('2 participants', { exact: true })).toBeVisible()
  await expect(card.getByText('CD', { exact: true })).toBeVisible()
  // The reader is not invited: no answer offered
  await expect(card.getByRole('button', { name: 'Yes' })).toHaveCount(0)
  await expect(card.getByRole('button', { name: 'No' })).toHaveCount(0)

  // Neither the text of the other clients nor a preview of its links
  await expect(message).not.toContainText('📅')
  await expect(message).not.toContainText(EVENT)
  await expect(message.getByTestId('link-preview')).toHaveCount(0)
  expect(previewed).toEqual([])
  await expectNoAxeViolations(browser)
})
