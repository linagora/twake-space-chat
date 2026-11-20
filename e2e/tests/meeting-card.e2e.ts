// A meeting of Twake Calendar announced in a room (Dxxx, updates D672): the
// text every client reads, and the meeting under `app.twake.chat.meeting`,
// drawn by Twake Chat as a card (Figma « Calendar / Event Invitation Card »)
// in place of its raw text and of the preview of its links. The stack has no
// form of Calendar to fill: Bob sends the message as « Schedule a meeting »
// does, through the API. Its links are on the Meet of the stack (its
// well-known, `http://127.0.0.1:8071`) and on the Calendar of the app
// (`TWAKE_CALENDAR_URL` of e2e.config.ts).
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

test('a meeting announced in a room shows as its card, without its raw links', async fixtures => {
  const { screen, browser } = fixtures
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
      url: EVENT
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
  await signIn(fixtures)
  await openRoom(fixtures, name)

  const message = screen.getByTestId('message').filter({ hasText: title })
  const card = message.getByTestId('meeting-card')
  await expect(card).toBeVisible({ timeout: 30_000 })
  await expect(card).toContainText('When')
  // The tile: the month and the day, each its own words
  await expect(card.getByText('Nov', { exact: true })).toBeVisible()
  await expect(card.getByText('12', { exact: true })).toBeVisible()
  await expect(
    card.getByRole('link', { name: 'Join the video conference' })
  ).toHaveAttribute('href', VIDEO)
  await expect(card.getByRole('button', { name: 'Copy link' })).toBeVisible()
  await expect(
    card.getByRole('link', { name: 'See in your Calendar' })
  ).toHaveAttribute('href', EVENT)

  // Neither the text of the other clients nor a preview of its links
  await expect(message).not.toContainText('📅')
  await expect(message).not.toContainText(EVENT)
  await expect(message.getByTestId('link-preview')).toHaveCount(0)
  expect(previewed).toEqual([])
  await expectNoAxeViolations(browser)
})
