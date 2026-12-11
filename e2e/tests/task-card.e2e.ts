// A link to a task of Twake Tasks in a message (`<TWAKE_TASKS_URL>/boards/
// <boardId>?task=<key>`) is drawn as a card under its text: title, status,
// done state, assignees, due date, and a click opens the task in a new tab.
// The card is live: the browser of the reader asks Tasks when the message is
// shown (`GET /api/boards/{boardId}/task?key={key}`, Bearer = the access token
// of the Twake SSO of the reader), never the homeserver (D211: no
// /preview_url). The SSO, the stack of the workplace and Tasks are outside
// the stack: answered here (`routeTwakeServices`), as the real ones answer.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobSends, createRoom } from './rooms'
import { routeTwakeServices } from './twakeServices'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const TASKS = 'https://tasks.twake.test'
const ENV = [`window.TWAKE_TASKS_URL = '${TASKS}'`]
const LINK = `${TASKS}/boards/b1?task=CHAT-12`
const GONE = `${TASKS}/boards/b1?task=GONE-9`

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-allow-methods': 'GET'
}

const TASK = {
  key: 'CHAT-12',
  title: 'Fix the login',
  status: 'In progress',
  done: false,
  assignees: [{ displayName: 'Alice Martin' }],
  dueDate: '2026-12-24'
}

test('a link to a task shows its card, read live with the token of the reader', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  const name = `Task card ${stamp}`
  const roomId = await createRoom(name, 'Hello')
  await bobSends(roomId, 'm.room.message', {
    msgtype: 'm.text',
    body: `Please look at ${LINK} ${stamp}`
  })
  await routeTwakeServices(browser, undefined, ENV)
  // The client in the page, as where there is no shared worker (D19): the
  // routes of the page do not see the requests of a shared worker
  await browser.addInitScript('delete window.SharedWorker')
  const read: { url: string; authorization: string | undefined }[] = []
  await browser.route(`${TASKS}/api/boards/**`, route => {
    if (route.request.method === 'OPTIONS')
      return route.fulfill({ status: 204, headers: cors })
    read.push({
      url: route.request.url,
      authorization: route.request.headers.authorization
    })
    return route.fulfill({ status: 200, headers: cors, json: TASK })
  })
  // The homeserver is asked for no preview of a link to a task
  const previewed: string[] = []
  await browser.route('**/preview_url?**', route => {
    previewed.push(route.request.url)
    return route.fulfill({ status: 404, headers: cors, json: {} })
  })
  await signIn(fixtures)
  await openRoom(fixtures, name)

  const message = screen.getByTestId('message').filter({ hasText: stamp })
  const card = message.getByTestId('task-card')
  await expect(card).toBeVisible({ timeout: 30_000 })
  await expect(card.getByText('Fix the login')).toBeVisible()
  await expect(card.getByText('In progress')).toBeVisible()
  await expect(card.getByText(/Alice Martin/)).toBeVisible()
  await expect(card.getByText(/Dec(ember)? 24/)).toBeVisible()
  await expect(card.getByText('Completed')).toHaveCount(0)
  // The text stays, the card opens the task in another tab
  await expect(message).toContainText('Please look at')
  const open = card.getByRole('link', { name: /Fix the login/ })
  await expect(open).toHaveAttribute('href', LINK)
  await expect(open).toHaveAttribute('target', '_blank')
  // Read live by the browser of the reader, with their token
  expect(read).toHaveLength(1)
  expect(read[0]).toEqual({
    url: `${TASKS}/api/boards/b1/task?key=CHAT-12`,
    authorization: 'Bearer sso-access'
  })
  expect(previewed).toEqual([])
  await expectNoAxeViolations(browser)
})

test('a task Tasks does not give leaves its link a plain link', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  const name = `Task gone ${stamp}`
  const roomId = await createRoom(name, 'Hello')
  await bobSends(roomId, 'm.room.message', {
    msgtype: 'm.text',
    body: `Gone ${GONE} ${stamp}`
  })
  await routeTwakeServices(browser, undefined, ENV)
  await browser.addInitScript('delete window.SharedWorker')
  let asked = 0
  await browser.route(`${TASKS}/api/boards/**`, route => {
    if (route.request.method === 'OPTIONS')
      return route.fulfill({ status: 204, headers: cors })
    asked += 1
    return route.fulfill({ status: 404, headers: cors, json: {} })
  })
  await signIn(fixtures)
  await openRoom(fixtures, name)

  const message = screen.getByTestId('message').filter({ hasText: stamp })
  await expect(message).toBeVisible({ timeout: 30_000 })
  await expect.poll(() => asked, { timeout: 15_000 }).toBeGreaterThan(0)
  await expect(message.getByTestId('task-card')).toHaveCount(0)
  await expect(message.getByRole('link', { name: GONE })).toBeVisible()
  await expectNoAxeViolations(browser)
})
