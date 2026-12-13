// The adapter of the card of a task: Twake Tasks asked with the access token
// of the Twake SSO of the reader, from their own browser (never through the
// homeserver, D211 is about /preview_url). The route is the one of Tasks
// (`GET /api/boards/{boardId}/task?key={key}`, contract of twake-tasks:
// 200 `{ key, title, status (column name or null), done, assignees
// [{ displayName, userId }], dueDate (null or YYYY-MM-DD), id, sectionId
// (null), estimate (days, null), canEdit, canMove (canEdit and not a
// subtask) }`, 404 for a board the
// reader is not a member of or an unknown key, 401 without a token): when it
// changes, `TASK_URL` below and the constant of the adapter are the two
// places to change.
import { type TaskSummary } from '@/application/ports/TaskReader'
import { describeTaskReaderContract } from '@/application/ports/contracts/TaskReader.contract'

import { TwakeTaskReader } from './TwakeTaskReader'

const TASKS = 'https://tasks.twake.test'
const TASK_URL = (boardId: string, key: string): string =>
  `${TASKS}/api/boards/${boardId}/task?key=${key}`

const TASK: TaskSummary = {
  key: 'CHAT-12',
  title: 'Fix the login',
  status: 'In progress',
  done: false,
  assignees: [{ displayName: 'Alice Martin', userId: 'u-alice' }],
  dueDate: '2026-12-24',
  id: 't-12',
  sectionId: 's-progress',
  estimate: 3,
  canEdit: true,
  canMove: true
}
const REF = { boardId: 'b1', key: 'CHAT-12' }

const json = (status: number, body: unknown = {}): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  })

interface FakeSession {
  getAuthorizationHeader: jest.Mock<Promise<string | null>, []>
  onUnauthorized: jest.Mock<Promise<boolean>, []>
}

const session = (header: string | null = 'Bearer sso-access'): FakeSession => ({
  getAuthorizationHeader: jest.fn(() => Promise.resolve(header)),
  // Reading a card must never send the reader back to sign in
  onUnauthorized: jest.fn(() => Promise.resolve(false))
})

/** Twake Tasks, answering what `answer` says of the address asked. */
function tasksAnswers(answer: (url: string) => Response | Promise<Response>): {
  calls: { url: string; init: RequestInit | undefined }[]
} {
  const calls: { url: string; init: RequestInit | undefined }[] = []
  global.fetch = jest.fn(
    (input: string | URL | Request, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : input.toString()
      calls.push({ url, init })
      return Promise.resolve(answer(url))
    }
  ) as never
  return { calls }
}

const readerOf = (
  tasksUrl: string | null = TASKS,
  s: FakeSession = session()
): TwakeTaskReader => new TwakeTaskReader(tasksUrl, s)

describe('TwakeTaskReader as TaskReader', () => {
  describeTaskReaderContract(() => {
    tasksAnswers(url => {
      if (url === TASK_URL('b1', 'CHAT-12')) return json(200, TASK)
      return json(404)
    })
    return Promise.resolve({
      port: readerOf(),
      known: { ref: REF, task: TASK },
      unknown: { boardId: 'b9', key: 'NOPE-1' },
      forbidden: { boardId: 'secret', key: 'CHAT-1' }
    })
  })
})

describe('TwakeTaskReader', () => {
  it('asks Tasks for the task of the board, with the token of the SSO', async () => {
    const { calls } = tasksAnswers(() => json(200, TASK))

    await readerOf().readTask(REF)

    expect(calls).toHaveLength(1)
    expect(calls[0]?.url).toBe(TASK_URL('b1', 'CHAT-12'))
    expect(new Headers(calls[0]?.init?.headers).get('authorization')).toBe(
      'Bearer sso-access'
    )
    expect(calls[0]?.init?.method ?? 'GET').toBe('GET')
  })

  it('writes the board and the key as one part of the path each', async () => {
    const { calls } = tasksAnswers(() => json(404))

    await readerOf().readTask({ boardId: 'a/../b', key: 'X?y=1' })

    const url = new URL(calls[0]?.url ?? '')
    expect(url.origin).toBe(TASKS)
    // The board is one part of the path, the key the one parameter `key`
    expect(url.pathname.split('/')).toHaveLength(5)
    expect([...url.searchParams.keys()]).toEqual(['key'])
    expect(url.searchParams.get('key')).toBe('X?y=1')
  })

  it('gives the task as Tasks tells it', async () => {
    tasksAnswers(() =>
      json(200, { ...TASK, done: true, assignees: [], dueDate: null })
    )

    expect(await readerOf().readTask(REF)).toEqual({
      ...TASK,
      done: true,
      assignees: [],
      dueDate: null
    })
  })

  it('gives a task that is in no column (status null)', async () => {
    tasksAnswers(() => json(200, { ...TASK, status: null }))

    expect(await readerOf().readTask(REF)).toEqual({ ...TASK, status: null })
  })

  it('keeps the assignees it can name when the list holds an empty entry', async () => {
    tasksAnswers(() =>
      json(200, {
        ...TASK,
        assignees: [null, { displayName: 'Bob Durand' }, {}, 'Carol']
      })
    )

    expect(await readerOf().readTask(REF)).toEqual({
      ...TASK,
      assignees: [{ displayName: 'Bob Durand', userId: null }],
      // An assignee Tasks cannot name for a write: no edit
      canEdit: false,
      canMove: false
    })
  })

  it('keeps the id of the task and of its section, its estimate and its right to edit', async () => {
    tasksAnswers(() => json(200, TASK))

    expect(await readerOf().readTask(REF)).toMatchObject({
      id: 't-12',
      sectionId: 's-progress',
      estimate: 3,
      canEdit: true,
      assignees: [{ displayName: 'Alice Martin', userId: 'u-alice' }]
    })
  })

  it('reads an older Tasks, which tells none of the new fields, as a task nobody may edit', async () => {
    tasksAnswers(() =>
      json(200, {
        key: 'CHAT-12',
        title: 'Fix the login',
        status: 'In progress',
        done: false,
        assignees: [{ displayName: 'Alice Martin' }],
        dueDate: '2026-12-24'
      })
    )

    expect(await readerOf().readTask(REF)).toEqual({
      key: 'CHAT-12',
      title: 'Fix the login',
      status: 'In progress',
      done: false,
      assignees: [{ displayName: 'Alice Martin', userId: null }],
      dueDate: '2026-12-24',
      id: null,
      sectionId: null,
      estimate: null,
      canEdit: false,
      canMove: false
    })
  })

  it('gives a task that is in no section (sectionId null) and has no estimate', async () => {
    tasksAnswers(() => json(200, { ...TASK, sectionId: null, estimate: null }))

    expect(await readerOf().readTask(REF)).toMatchObject({
      sectionId: null,
      estimate: null,
      canEdit: true
    })
  })

  it.each([
    ['says false', { canEdit: false }],
    ['is no boolean', { canEdit: 'yes' }],
    ['is missing', { canEdit: undefined }],
    ['is true but the task has no id', { id: undefined }],
    ['is true but the id is no text', { id: 12 }],
    [
      'is true but an assignee has no userId',
      { assignees: [{ displayName: 'Alice Martin' }] }
    ],
    [
      // The list is sent whole on a change: one dropped from the card would
      // be removed from the task
      'is true but an assignee has a userId and no readable name',
      {
        assignees: [
          { displayName: 'Alice Martin', userId: 'u-alice' },
          { userId: 'u-bob' }
        ]
      }
    ],
    [
      'is true but one of two assignees has no userId',
      {
        assignees: [
          { displayName: 'Alice Martin', userId: 'u-alice' },
          { displayName: 'Bob Durand', userId: 42 }
        ]
      }
    ]
  ])('lets nobody edit when canEdit %s', async (_, change) => {
    tasksAnswers(() => json(200, { ...TASK, ...change }))

    const task = await readerOf().readTask(REF)
    expect(task?.canEdit).toBe(false)
    // What may not be edited may not be moved
    expect(task?.canMove).toBe(false)
    // The card still shows
    expect(task?.title).toBe('Fix the login')
  })

  it.each([
    ['a text', '3'],
    ['not a number', Number.NaN],
    ['negative', -1],
    ['a list', [3]]
  ])('reads an estimate that is %s as unknown', async (_, estimate) => {
    tasksAnswers(() => json(200, { ...TASK, estimate }))

    expect((await readerOf().readTask(REF))?.estimate).toBeNull()
  })

  it('keeps the right to move a task, read from the answer', async () => {
    tasksAnswers(() => json(200, TASK))

    expect(await readerOf().readTask(REF)).toMatchObject({
      canEdit: true,
      canMove: true
    })
  })

  it('lets a subtask be edited but not moved (canMove false)', async () => {
    tasksAnswers(() => json(200, { ...TASK, canMove: false }))

    expect(await readerOf().readTask(REF)).toMatchObject({
      canEdit: true,
      canMove: false
    })
  })

  it.each([
    ['is missing', { canMove: undefined }],
    ['is no boolean', { canMove: 'yes' }],
    ['is a number', { canMove: 1 }],
    ['is null', { canMove: null }]
  ])('lets nobody move the task when canMove %s', async (_, change) => {
    tasksAnswers(() => json(200, { ...TASK, ...change }))

    const task = await readerOf().readTask(REF)
    expect(task?.canMove).toBe(false)
    // Its other fields are not lost
    expect(task?.canEdit).toBe(true)
    expect(task?.title).toBe('Fix the login')
  })

  it('lets nobody move the task Tasks says may not be edited, whatever canMove says', async () => {
    tasksAnswers(() => json(200, { ...TASK, canEdit: false, canMove: true }))

    const task = await readerOf().readTask(REF)
    expect(task?.canEdit).toBe(false)
    expect(task?.canMove).toBe(false)
  })

  it('lets nobody move the task when an assignee cannot be named for a write', async () => {
    tasksAnswers(() =>
      json(200, {
        ...TASK,
        canMove: true,
        assignees: [{ displayName: 'Alice Martin' }]
      })
    )

    const task = await readerOf().readTask(REF)
    expect(task?.canEdit).toBe(false)
    expect(task?.canMove).toBe(false)
  })

  it('lets a task with no assignee be edited', async () => {
    tasksAnswers(() => json(200, { ...TASK, assignees: [] }))

    expect((await readerOf().readTask(REF))?.canEdit).toBe(true)
  })

  it('asks nothing without the address of Tasks', async () => {
    const { calls } = tasksAnswers(() => json(200, TASK))

    expect(await readerOf(null).readTask(REF)).toBeNull()
    expect(calls).toEqual([])
  })

  it('asks nothing when the reader is not signed in to the Twake SSO', async () => {
    const { calls } = tasksAnswers(() => json(200, TASK))

    expect(await readerOf(TASKS, session(null)).readTask(REF)).toBeNull()
    expect(calls).toEqual([])
  })

  it.each([401, 403, 404, 500, 503])(
    'says null, and does not fail, when Tasks answers %i',
    async status => {
      tasksAnswers(() => json(status))

      expect(await readerOf().readTask(REF)).toBeNull()
    }
  )

  it('never sends the reader back to sign in because of a card', async () => {
    tasksAnswers(() => json(401))
    const s = session()

    await readerOf(TASKS, s).readTask(REF)

    expect(s.onUnauthorized).not.toHaveBeenCalled()
  })

  it('says null when Tasks cannot be reached', async () => {
    global.fetch = jest.fn(() =>
      Promise.reject(new TypeError('Failed to fetch'))
    ) as never

    expect(await readerOf().readTask(REF)).toBeNull()
  })

  it.each([
    ['not JSON', new Response('<html>login</html>', { status: 200 })],
    ['a list', json(200, [TASK])],
    ['a task without a key', json(200, { ...TASK, key: undefined })],
    ['a task without a title', json(200, { ...TASK, title: undefined })],
    ['a title that is no text', json(200, { ...TASK, title: 42 })],
    ['a done state that is no boolean', json(200, { ...TASK, done: 'yes' })]
  ])('says null for an answer that is %s', async (_, answer) => {
    tasksAnswers(() => answer.clone())

    expect(await readerOf().readTask(REF)).toBeNull()
  })

  it('does not ask the homeserver nor any other host', async () => {
    const { calls } = tasksAnswers(() => json(200, TASK))

    await readerOf().readTask(REF)

    expect(calls.map(({ url }) => new URL(url).origin)).toEqual([TASKS])
  })
})
