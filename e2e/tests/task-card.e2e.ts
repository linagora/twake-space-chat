// A link to a task of Twake Tasks in a message (`<TWAKE_TASKS_URL>/boards/
// <boardId>?task=<key>`) is drawn as a card under its text: title, status,
// done state, assignees, due date, and a click opens the task in a new tab.
// The card is live: the browser of the reader asks Tasks when the message is
// shown (`GET /api/boards/{boardId}`, the regular API: the board, its sections,
// members and tasks; Bearer = the access token of the Twake SSO of the
// reader), never the homeserver (D211: no /preview_url). The SSO, the stack
// of the workplace and Tasks are outside the stack: answered here
// (`routeTwakeServices`), as the real ones answer. Where the reader is an
// editor of the board, the card changes the section and the assignees in
// place (the same board read, `POST .../tasks/{id}/move`,
// `PUT .../tasks/{id}/assignees`), shown at once and put back, with an error
// toast, when Tasks refuses.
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
  'access-control-allow-methods': 'GET, POST, PUT'
}

const ALICE = {
  userId: 'u-alice',
  email: 'alice@twake.test',
  name: 'Alice Martin',
  avatar: null
}
const BOB = {
  userId: 'u-bob',
  email: 'bob@twake.test',
  name: 'Bob Durand',
  avatar: null
}
const SECTIONS = [
  { id: 's-todo', name: 'To do', category: 'unstarted' },
  { id: 's-progress', name: 'In progress', category: 'started' },
  { id: 's-review', name: 'Review', category: 'started' }
]

/** The board of the regular API of Tasks, with the task CHAT-12 on it. */
const BOARD = {
  id: 'b1',
  role: 'editor',
  archived: false,
  members: [ALICE, BOB],
  sections: SECTIONS,
  tasks: [
    {
      id: 't-12',
      key: 'CHAT-12',
      sectionId: 's-progress',
      parentId: null,
      title: 'Fix the login',
      estimate: 3,
      dueDate: '2026-12-24',
      completedAt: null,
      assignees: [ALICE]
    }
  ]
}

test('a link to a task shows its card, read live with the token of the reader', async ({
  app,
  browser,
  screen
}) => {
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
    return route.fulfill({ status: 200, headers: cors, json: BOARD })
  })
  // The homeserver is asked for no preview of a link to a task
  const previewed: string[] = []
  await browser.route('**/preview_url?**', route => {
    previewed.push(route.request.url)
    return route.fulfill({ status: 404, headers: cors, json: {} })
  })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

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
  // The regular route of the board, none of the routes made for Chat
  expect(read.length).toBeGreaterThan(0)
  for (const one of read)
    expect(one).toEqual({
      url: `${TASKS}/api/boards/b1`,
      authorization: 'Bearer sso-access'
    })
  expect(previewed).toEqual([])
  await expectNoAxeViolations(browser)
})

test('a task Tasks does not give leaves its link a plain link', async ({
  app,
  browser,
  screen
}) => {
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
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const message = screen.getByTestId('message').filter({ hasText: stamp })
  await expect(message).toBeVisible({ timeout: 30_000 })
  await expect.poll(() => asked, { timeout: 15_000 }).toBeGreaterThan(0)
  await expect(message.getByTestId('task-card')).toHaveCount(0)
  await expect(message.getByRole('link', { name: GONE })).toBeVisible()
  await expectNoAxeViolations(browser)
})

interface Edit {
  method: string
  url: string
  body: unknown
}

/**
 * Tasks that edits: the board, and what the card sends. It keeps its state
 * per call, as Tasks does: the card reads the board again after each change
 * and when a menu opens, and shows what Tasks says.
 */
async function routeEditableTasks(
  browser: Parameters<typeof routeTwakeServices>[0],
  { refuse }: { refuse: boolean }
): Promise<Edit[]> {
  const edits: Edit[] = []
  let board = structuredClone(BOARD)
  await browser.route(`${TASKS}/api/boards/**`, route => {
    const { method, url } = route.request
    if (method === 'OPTIONS')
      return route.fulfill({ status: 204, headers: cors })
    if (method === 'GET')
      return route.fulfill({ status: 200, headers: cors, json: board })
    const body = JSON.parse(route.request.postData ?? 'null')
    edits.push({ method, url, body })
    if (refuse) return route.fulfill({ status: 403, headers: cors, json: {} })
    const [task] = board.tasks
    if (task && url.endsWith('/move')) {
      board = {
        ...board,
        tasks: [{ ...task, sectionId: body.sectionId }]
      }
    } else if (task && url.endsWith('/assignees')) {
      board = {
        ...board,
        tasks: [
          {
            ...task,
            assignees: board.members.filter(m =>
              body.userIds.includes(m.userId)
            )
          }
        ]
      }
    }
    return route.fulfill({ status: 204, headers: cors })
  })
  return edits
}

test('the card changes the section and the assignees of a task in place', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Task edit ${stamp}`
  const roomId = await createRoom(name, 'Hello')
  await bobSends(roomId, 'm.room.message', {
    msgtype: 'm.text',
    body: `Please look at ${LINK} ${stamp}`
  })
  await routeTwakeServices(browser, undefined, ENV)
  await browser.addInitScript('delete window.SharedWorker')
  const edits = await routeEditableTasks(browser, { refuse: false })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const card = screen
    .getByTestId('message')
    .filter({ hasText: stamp })
    .getByTestId('task-card')
  await expect(card).toBeVisible({ timeout: 30_000 })
  await expect(card.getByText(/3 days/)).toBeVisible()
  const section = card.getByRole('button', { name: /section/i })
  await expect(section).toContainText('In progress')

  // The options are read when the menu opens, the choice is saved at once
  await section.click()
  await screen.getByRole('menuitemradio', { name: 'Review' }).click()
  await expect(section).toContainText('Review')
  await expect.poll(() => edits.length).toBe(1)
  expect(edits[0]).toEqual({
    method: 'POST',
    url: `${TASKS}/api/boards/b1/tasks/t-12/move`,
    body: { sectionId: 's-review' }
  })

  const assignees = card.getByRole('button', { name: /assignees/i })
  await assignees.click()
  await screen.getByRole('menuitemcheckbox', { name: 'Bob Durand' }).click()
  // The menu is modal: the page is aria-hidden while it is open
  await browser.keyboard.press('Escape')
  await expect(assignees).toContainText('Bob Durand')
  await expect(assignees).toContainText('Alice Martin')
  await expect.poll(() => edits.length).toBe(2)
  expect(edits[1]).toEqual({
    method: 'PUT',
    url: `${TASKS}/api/boards/b1/tasks/t-12/assignees`,
    body: { userIds: ['u-alice', 'u-bob'] }
  })
  await expectNoAxeViolations(browser)
})

test('a refused change goes back to the old value, with an error toast', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Task refused ${stamp}`
  const roomId = await createRoom(name, 'Hello')
  await bobSends(roomId, 'm.room.message', {
    msgtype: 'm.text',
    body: `Please look at ${LINK} ${stamp}`
  })
  await routeTwakeServices(browser, undefined, ENV)
  await browser.addInitScript('delete window.SharedWorker')
  await routeEditableTasks(browser, { refuse: true })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const card = screen
    .getByTestId('message')
    .filter({ hasText: stamp })
    .getByTestId('task-card')
  const section = card.getByRole('button', { name: /section/i })
  await expect(section).toContainText('In progress', { timeout: 30_000 })
  await section.click()
  await screen.getByRole('menuitemradio', { name: 'Review' }).click()

  await expect(screen.getByRole('alert')).toBeVisible()
  await expect(section).toContainText('In progress')
  await expectNoAxeViolations(browser)
})

test('a task the reader may not edit shows no menu button', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Task readonly ${stamp}`
  const roomId = await createRoom(name, 'Hello')
  await bobSends(roomId, 'm.room.message', {
    msgtype: 'm.text',
    body: `Please look at ${LINK} ${stamp}`
  })
  await routeTwakeServices(browser, undefined, ENV)
  await browser.addInitScript('delete window.SharedWorker')
  await browser.route(`${TASKS}/api/boards/**`, route => {
    if (route.request.method === 'OPTIONS')
      return route.fulfill({ status: 204, headers: cors })
    return route.fulfill({
      status: 200,
      headers: cors,
      json: { ...BOARD, role: 'viewer' }
    })
  })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const card = screen
    .getByTestId('message')
    .filter({ hasText: stamp })
    .getByTestId('task-card')
  await expect(card.getByText('Fix the login')).toBeVisible({ timeout: 30_000 })
  await expect(card.getByText(/Alice Martin/)).toBeVisible()
  await expect(card.getByRole('button')).toHaveCount(0)
  await expectNoAxeViolations(browser)
})
