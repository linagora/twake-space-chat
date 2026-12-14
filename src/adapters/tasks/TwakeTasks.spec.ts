// The adapter of the card of a task: Twake Tasks asked with the access token
// of the Twake SSO of the reader, from their own browser (never through the
// homeserver, D211 is about /preview_url). One class reads the task and
// writes its changes, on the regular API of Tasks (base `{tasksUrl}/api`,
// Bearer token, packages/api-contract of twake-tasks):
// - `GET /boards/{boardId}` -> 200 a board `{ role: viewer | editor | admin,
//   archived, members: [{ userId, email, name | null, avatar | null }],
//   sections: [{ id, name, category }] in board order, tasks: [{ id, key,
//   sectionId | null, parentId | null, title, estimate (days, left out when
//   not set), dueDate | null, completedAt | null, assignees: [person] }] }`,
//   404 for a board the reader is not a member of, 401 without a token;
// - `POST /boards/{boardId}/tasks/{taskId}/move` `{ sectionId }` -> 204;
// - `PUT /boards/{boardId}/tasks/{taskId}/assignees` `{ userIds }` -> 204.
// The board can weigh megabytes: reads of one board in flight together make
// one request, nothing is kept once it ends, and a read that starts after a
// write has ended never reuses a request started before.
import { type TaskOptions } from '@/application/ports/TaskEditor'
import { type TaskSummary } from '@/application/ports/TaskReader'
import { describeTaskEditorContract } from '@/application/ports/contracts/TaskEditor.contract'
import { describeTaskReaderContract } from '@/application/ports/contracts/TaskReader.contract'

import { TwakeTasks } from './TwakeTasks'

const TASKS = 'https://tasks.twake.test'
const BOARD_URL = (boardId: string): string => `${TASKS}/api/boards/${boardId}`
const MOVE_URL = (boardId: string, taskId: string): string =>
  `${BOARD_URL(boardId)}/tasks/${taskId}/move`
const ASSIGN_URL = (boardId: string, taskId: string): string =>
  `${BOARD_URL(boardId)}/tasks/${taskId}/assignees`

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
  { id: 's-review', name: 'Review', category: 'started' },
  { id: 's-done', name: 'Done', category: 'completed' }
]
const OPTIONS: TaskOptions = {
  sections: SECTIONS.map(({ id, name }) => ({ id, name })),
  members: [
    { userId: 'u-alice', displayName: 'Alice Martin' },
    { userId: 'u-bob', displayName: 'Bob Durand' }
  ]
}

const BOARD_TASK = {
  id: 't-12',
  key: 'CHAT-12',
  sectionId: 's-progress',
  parentId: null,
  title: 'Fix the login',
  estimate: 3,
  dueDate: '2026-12-24',
  completedAt: null,
  assignees: [ALICE],
  description: 'many other fields are ignored',
  labels: []
}
type Json = Record<string, unknown>
const boardOf = (over: Json = {}, task: Json = {}): Json => ({
  id: 'b1',
  name: 'Chat',
  role: 'editor',
  archived: false,
  members: [ALICE, BOB],
  sections: SECTIONS,
  tasks: [
    { ...BOARD_TASK, id: 't-1', key: 'CHAT-1', title: 'Another' },
    { ...BOARD_TASK, id: 't-120', key: 'CHAT-120', title: 'Prefix' },
    { ...BOARD_TASK, ...task }
  ],
  ...over
})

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
const noContent = (): Response => new Response(null, { status: 204 })

interface FakeSession {
  getAuthorizationHeader: jest.Mock<Promise<string | null>, []>
  onUnauthorized: jest.Mock<Promise<boolean>, []>
}

const session = (header: string | null = 'Bearer sso-access'): FakeSession => ({
  getAuthorizationHeader: jest.fn(() => Promise.resolve(header)),
  // A card or an edit must never send the reader back to sign in
  onUnauthorized: jest.fn(() => Promise.resolve(false))
})

interface Call {
  url: string
  init: RequestInit | undefined
}

/** Twake Tasks, answering what `answer` says of the address asked. */
function tasksAnswers(answer: (call: Call) => Response | Promise<Response>): {
  calls: Call[]
} {
  const calls: Call[] = []
  global.fetch = jest.fn(
    (input: string | URL | Request, init?: RequestInit) => {
      const call = {
        url: input instanceof Request ? input.url : input.toString(),
        init
      }
      calls.push(call)
      return Promise.resolve(answer(call))
    }
  ) as never
  return { calls }
}

/**
 * A Tasks with one board `b1` that its own routes change, as the real one:
 * the board is read as it is when the request arrives. `secret` is a board
 * the reader is not a member of.
 */
function playedTasks(): { calls: Call[]; board: Json } {
  const state = { board: boardOf() }
  const tasks = (): Json[] => state.board.tasks as Json[]
  const { calls } = tasksAnswers(({ url, init }) => {
    const method = init?.method ?? 'GET'
    if (url.startsWith(BOARD_URL('secret')))
      return method === 'GET' ? json(404) : json(403)
    if (url === BOARD_URL('b1')) return json(200, state.board)
    const body = JSON.parse(textOf(init)) as Json
    const task = tasks().find(({ id }) => id === 't-12')
    if (url === MOVE_URL('b1', 't-12') && method === 'POST' && task) {
      const section = SECTIONS.find(({ id }) => id === body.sectionId)
      if (body.sectionId !== null && !section) return json(400)
      task.sectionId = body.sectionId
      return noContent()
    }
    if (url === ASSIGN_URL('b1', 't-12') && method === 'PUT' && task) {
      const people = (body.userIds as string[]).map(id =>
        state.board.members instanceof Array
          ? (state.board.members as Json[]).find(m => m.userId === id)
          : undefined
      )
      if (people.some(person => !person)) return json(400)
      task.assignees = people
      return noContent()
    }
    return json(404)
  })
  return {
    calls,
    get board() {
      return state.board
    }
  }
}

const tasksOf = (
  tasksUrl: string | null = TASKS,
  s: FakeSession = session()
): TwakeTasks => new TwakeTasks(tasksUrl, s)

// What the card sends is always a JSON text
const textOf = (init: RequestInit | undefined): string =>
  typeof init?.body === 'string' ? init.body : 'null'
const bodyOf = (call: Call | undefined): unknown =>
  JSON.parse(textOf(call?.init))
const headerOf = (call: Call | undefined, name: string): string | null =>
  new Headers(call?.init?.headers).get(name)
const flush = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0))
const reads = (calls: Call[], boardId = 'b1'): Call[] =>
  calls.filter(
    ({ url, init }) =>
      url === BOARD_URL(boardId) && (init?.method ?? 'GET') === 'GET'
  )

describe('TwakeTasks as TaskReader', () => {
  describeTaskReaderContract(() => {
    playedTasks()
    return Promise.resolve({
      port: tasksOf(),
      known: { ref: REF, task: TASK },
      unknown: { boardId: 'b9', key: 'NOPE-1' },
      forbidden: { boardId: 'secret', key: 'CHAT-1' }
    })
  })
})

describe('TwakeTasks as TaskEditor', () => {
  describeTaskEditorContract(() => {
    playedTasks()
    const tasks = tasksOf()
    return Promise.resolve({
      port: tasks,
      board: { boardId: 'b1', taskId: 't-12', options: OPTIONS },
      forbiddenBoardId: 'secret',
      foreignSectionId: 's-elsewhere',
      strangerUserId: 'u-stranger',
      readBack: async () => {
        const read = await tasks.readTask(REF)
        return (
          read && {
            sectionId: read.sectionId,
            assigneeIds: read.assignees.flatMap(who => who.userId ?? [])
          }
        )
      }
    })
  })
})

describe('TwakeTasks reads a task', () => {
  it('asks Tasks for the board, with the token of the SSO', async () => {
    const { calls } = tasksAnswers(() => json(200, boardOf()))

    await tasksOf().readTask(REF)

    expect(calls).toHaveLength(1)
    expect(calls[0]?.url).toBe(BOARD_URL('b1'))
    expect(new Headers(calls[0]?.init?.headers).get('authorization')).toBe(
      'Bearer sso-access'
    )
    expect(calls[0]?.init?.method ?? 'GET').toBe('GET')
  })

  it('writes the board as one part of the path, and asks no parameter', async () => {
    const { calls } = tasksAnswers(() => json(404))

    await tasksOf().readTask({ boardId: 'a/../b?x=1', key: 'X-1' })

    const url = new URL(calls[0]?.url ?? '')
    expect(url.origin).toBe(TASKS)
    expect(url.search).toBe('')
    // /api/boards/{board}
    expect(url.pathname.split('/')).toHaveLength(4)
  })

  it('gives the task as the board tells it', async () => {
    tasksAnswers(() =>
      json(200, boardOf({}, { completedAt: '2026-12-01T10:00:00Z' }))
    )

    expect(await tasksOf().readTask(REF)).toEqual({ ...TASK, done: true })
  })

  it('takes the task whose key is exactly the one asked, among the others', async () => {
    tasksAnswers(() => json(200, boardOf()))

    expect((await tasksOf().readTask({ ...REF, key: 'CHAT-1' }))?.title).toBe(
      'Another'
    )
    expect((await tasksOf().readTask({ ...REF, key: 'CHAT-12' }))?.title).toBe(
      'Fix the login'
    )
    expect(await tasksOf().readTask({ ...REF, key: 'CHAT-2' })).toBeNull()
    expect(await tasksOf().readTask({ ...REF, key: 'chat-12' })).toBeNull()
  })

  it('names the status after the section of the task, null when it has none', async () => {
    tasksAnswers(() => json(200, boardOf({}, { sectionId: null })))

    expect(await tasksOf().readTask(REF)).toMatchObject({
      status: null,
      sectionId: null
    })
  })

  it('has no status for a section the board does not list', async () => {
    tasksAnswers(() => json(200, boardOf({}, { sectionId: 's-gone' })))

    expect((await tasksOf().readTask(REF))?.status).toBeNull()
  })

  it('shows the e-mail of an assignee who has no name', async () => {
    tasksAnswers(() =>
      json(200, boardOf({}, { assignees: [{ ...BOB, name: null }, ALICE] }))
    )

    const task = await tasksOf().readTask(REF)
    expect(task?.assignees).toEqual([
      { displayName: 'bob@twake.test', userId: 'u-bob' },
      { displayName: 'Alice Martin', userId: 'u-alice' }
    ])
    // Both can be sent back whole
    expect(task?.canEdit).toBe(true)
  })

  it('gives a task with no assignee, no due date and no estimate', async () => {
    tasksAnswers(() => {
      const { estimate: _estimate, ...bare } = BOARD_TASK
      return json(200, {
        ...boardOf(),
        tasks: [{ ...bare, assignees: [], dueDate: null }]
      })
    })

    expect(await tasksOf().readTask(REF)).toEqual({
      ...TASK,
      assignees: [],
      dueDate: null,
      estimate: null
    })
  })

  it.each([
    ['a text', '3'],
    ['negative', -1],
    ['a list', [3]],
    ['null', null]
  ])('reads an estimate that is %s as unknown', async (_, estimate) => {
    tasksAnswers(() => json(200, boardOf({}, { estimate })))

    expect((await tasksOf().readTask(REF))?.estimate).toBeNull()
  })

  it('keeps an estimate of half a day', async () => {
    tasksAnswers(() => json(200, boardOf({}, { estimate: 0.5 })))

    expect((await tasksOf().readTask(REF))?.estimate).toBe(0.5)
  })

  it.each([
    ['an editor', { role: 'editor' }, true],
    ['an admin', { role: 'admin' }, true],
    ['a viewer', { role: 'viewer' }, false],
    ['of an unknown role', { role: 'owner' }, false],
    ['of no role', { role: undefined }, false],
    ['of a role that is no text', { role: 7 }, false],
    ['on an archived board', { archived: true }, false],
    [
      'on a board that does not say it is archived',
      { archived: undefined },
      false
    ],
    ['on a board whose archived is no boolean', { archived: 'no' }, false]
  ])('lets %s edit: %s', async (_, change, canEdit) => {
    tasksAnswers(() => json(200, boardOf(change)))

    const task = await tasksOf().readTask(REF)
    expect(task?.canEdit).toBe(canEdit)
    // What may not be edited may not be moved
    expect(task?.canMove).toBe(canEdit)
    // The card still shows
    expect(task?.title).toBe('Fix the login')
  })

  it.each([
    [
      'has no user id',
      [{ name: 'Alice Martin', email: 'a@twake.test' }],
      [{ displayName: 'Alice Martin', userId: null }]
    ],
    [
      'has a user id that is no text',
      [{ ...BOB, userId: 42 }],
      [{ displayName: 'Bob Durand', userId: null }]
    ],
    ['has neither a name nor an e-mail', [{ userId: 'u-bob', name: null }], []],
    ['is empty', [null, {}, 'Carol'], []]
  ])(
    'lets nobody edit when an assignee %s (the list is sent whole)',
    async (_, unreadable, shown) => {
      tasksAnswers(() =>
        json(200, boardOf({}, { assignees: [ALICE, ...unreadable] }))
      )

      const task = await tasksOf().readTask(REF)
      expect(task?.canEdit).toBe(false)
      expect(task?.canMove).toBe(false)
      expect(task?.assignees).toEqual([
        { displayName: 'Alice Martin', userId: 'u-alice' },
        ...shown
      ])
    }
  )

  it('lets a subtask be edited but not moved', async () => {
    tasksAnswers(() => json(200, boardOf({}, { parentId: 't-1' })))

    expect(await tasksOf().readTask(REF)).toMatchObject({
      canEdit: true,
      canMove: false
    })
  })

  it('lets a task with no assignee be edited', async () => {
    tasksAnswers(() => json(200, boardOf({}, { assignees: [] })))

    expect((await tasksOf().readTask(REF))?.canEdit).toBe(true)
  })

  it('asks nothing without the address of Tasks', async () => {
    const { calls } = tasksAnswers(() => json(200, boardOf()))

    expect(await tasksOf(null).readTask(REF)).toBeNull()
    expect(calls).toEqual([])
  })

  it('asks nothing when the reader is not signed in to the Twake SSO', async () => {
    const { calls } = tasksAnswers(() => json(200, boardOf()))

    expect(await tasksOf(TASKS, session(null)).readTask(REF)).toBeNull()
    expect(calls).toEqual([])
  })

  it.each([401, 403, 404, 500, 503])(
    'says null, and does not fail, when Tasks answers %i',
    async status => {
      tasksAnswers(() => json(status))

      expect(await tasksOf().readTask(REF)).toBeNull()
    }
  )

  it('never sends the reader back to sign in because of a card', async () => {
    tasksAnswers(() => json(401))
    const s = session()

    await tasksOf(TASKS, s).readTask(REF)

    expect(s.onUnauthorized).not.toHaveBeenCalled()
  })

  it('says null when Tasks cannot be reached', async () => {
    global.fetch = jest.fn(() =>
      Promise.reject(new TypeError('Failed to fetch'))
    ) as never

    expect(await tasksOf().readTask(REF)).toBeNull()
  })

  it.each([
    ['not JSON', () => new Response('<html>login</html>', { status: 200 })],
    ['a list', () => json(200, [boardOf()])],
    ['a board without tasks', () => json(200, boardOf({ tasks: undefined }))],
    [
      'a board whose tasks are no list',
      () => json(200, boardOf({ tasks: {} }))
    ],
    [
      'a task without a title',
      () => json(200, boardOf({}, { title: undefined }))
    ],
    [
      'a task whose title is no text',
      () => json(200, boardOf({}, { title: 42 }))
    ],
    ['a task without an id', () => json(200, boardOf({}, { id: undefined }))]
  ])('says null for an answer that is %s', async (_, answer) => {
    tasksAnswers(answer)

    expect(await tasksOf().readTask(REF)).toBeNull()
  })

  it('reads the task through the entries of the board it cannot read', async () => {
    tasksAnswers(() =>
      json(200, { ...boardOf(), tasks: [null, 'x', {}, { ...BOARD_TASK }] })
    )

    expect(await tasksOf().readTask(REF)).toEqual(TASK)
  })

  it('does not ask the homeserver nor any other host', async () => {
    const { calls } = tasksAnswers(() => json(200, boardOf()))

    await tasksOf().readTask(REF)

    expect(calls.map(({ url }) => new URL(url).origin)).toEqual([TASKS])
  })
})

describe('TwakeTasks gives the options of a board', () => {
  it('reads the board with the token of the SSO', async () => {
    const { calls } = tasksAnswers(() => json(200, boardOf()))

    await tasksOf().readOptions('b1')

    expect(calls).toHaveLength(1)
    expect(calls[0]?.url).toBe(BOARD_URL('b1'))
    expect(calls[0]?.init?.method ?? 'GET').toBe('GET')
    expect(headerOf(calls[0], 'authorization')).toBe('Bearer sso-access')
  })

  it('offers the sections in board order and the members by name', async () => {
    tasksAnswers(() => json(200, boardOf()))

    expect(await tasksOf().readOptions('b1')).toEqual(OPTIONS)
  })

  it('names a member who has no name by their e-mail', async () => {
    tasksAnswers(() =>
      json(200, boardOf({ members: [{ ...BOB, name: null }, ALICE] }))
    )

    expect((await tasksOf().readOptions('b1')).members).toEqual([
      { userId: 'u-bob', displayName: 'bob@twake.test' },
      { userId: 'u-alice', displayName: 'Alice Martin' }
    ])
  })

  it('drops the options it cannot read, and keeps the others', async () => {
    tasksAnswers(() =>
      json(
        200,
        boardOf({
          sections: [{ id: 's1', name: 'To do' }, { id: 2 }, null, {}],
          members: [ALICE, { userId: 'u2' }, { name: 'No id' }, 'x']
        })
      )
    )

    expect(await tasksOf().readOptions('b1')).toEqual({
      sections: [{ id: 's1', name: 'To do' }],
      members: [{ userId: 'u-alice', displayName: 'Alice Martin' }]
    })
  })

  it.each([
    ['not JSON', () => new Response('<html>login</html>', { status: 200 })],
    ['a list', () => json(200, [])],
    ['without sections', () => json(200, boardOf({ sections: undefined }))],
    ['without members', () => json(200, boardOf({ members: undefined }))]
  ])('rejects a board that is %s', async (_, answer) => {
    tasksAnswers(answer)

    await expect(tasksOf().readOptions('b1')).rejects.toThrow()
  })

  it('rejects, and asks nothing, without the address of Tasks', async () => {
    const { calls } = tasksAnswers(() => json(200, boardOf()))

    await expect(tasksOf(null).readOptions('b1')).rejects.toBeInstanceOf(Error)
    expect(calls).toEqual([])
  })

  it('rejects, and asks nothing, when the reader is not signed in', async () => {
    const { calls } = tasksAnswers(() => json(200, boardOf()))

    await expect(
      tasksOf(TASKS, session(null)).readOptions('b1')
    ).rejects.toBeInstanceOf(Error)
    expect(calls).toEqual([])
  })
})

describe('TwakeTasks writes', () => {
  it('moves a task by one POST of its section, as JSON', async () => {
    const { calls } = tasksAnswers(() => noContent())

    await tasksOf().moveTask({
      boardId: 'b1',
      taskId: 't-12',
      sectionId: 's-progress'
    })

    expect(calls).toHaveLength(1)
    expect(calls[0]?.url).toBe(MOVE_URL('b1', 't-12'))
    expect(calls[0]?.init?.method).toBe('POST')
    expect(headerOf(calls[0], 'authorization')).toBe('Bearer sso-access')
    expect(headerOf(calls[0], 'content-type')).toMatch(/application\/json/)
    expect(bodyOf(calls[0])).toEqual({ sectionId: 's-progress' })
  })

  it('moves a task out of every section by a null section', async () => {
    const { calls } = tasksAnswers(() => noContent())

    await tasksOf().moveTask({ boardId: 'b1', taskId: 't-12', sectionId: null })

    expect(bodyOf(calls[0])).toEqual({ sectionId: null })
  })

  it('sets the assignees by one PUT of the whole list, as JSON', async () => {
    const { calls } = tasksAnswers(() => noContent())

    await tasksOf().setAssignees({
      boardId: 'b1',
      taskId: 't-12',
      userIds: ['u-alice', 'u-bob']
    })

    expect(calls).toHaveLength(1)
    expect(calls[0]?.url).toBe(ASSIGN_URL('b1', 't-12'))
    expect(calls[0]?.init?.method).toBe('PUT')
    expect(headerOf(calls[0], 'authorization')).toBe('Bearer sso-access')
    expect(headerOf(calls[0], 'content-type')).toMatch(/application\/json/)
    expect(bodyOf(calls[0])).toEqual({ userIds: ['u-alice', 'u-bob'] })
  })

  it('writes the board and the task as one part of the path each', async () => {
    const { calls } = tasksAnswers(() => noContent())

    await tasksOf().moveTask({
      boardId: 'a/../b',
      taskId: 'x?y=1',
      sectionId: null
    })

    const url = new URL(calls[0]?.url ?? '')
    expect(url.origin).toBe(TASKS)
    expect(url.search).toBe('')
    // /api/boards/{board}/tasks/{task}/move
    expect(url.pathname.split('/')).toHaveLength(7)
  })

  it('asks nothing but Tasks', async () => {
    const { calls } = tasksAnswers(() => noContent())

    await tasksOf().setAssignees({ boardId: 'b1', taskId: 't', userIds: [] })

    expect(calls.map(({ url }) => new URL(url).origin)).toEqual([TASKS])
  })

  it.each([400, 401, 403, 404, 409, 500, 503])(
    'rejects every call when Tasks answers %i',
    async status => {
      tasksAnswers(() => json(status))
      const tasks = tasksOf()

      await expect(tasks.readOptions('b1')).rejects.toBeInstanceOf(Error)
      await expect(
        tasks.moveTask({ boardId: 'b1', taskId: 't', sectionId: null })
      ).rejects.toBeInstanceOf(Error)
      await expect(
        tasks.setAssignees({ boardId: 'b1', taskId: 't', userIds: [] })
      ).rejects.toBeInstanceOf(Error)
    }
  )

  it('never sends the reader back to sign in because of an edit', async () => {
    tasksAnswers(() => json(401))
    const s = session()

    await tasksOf(TASKS, s)
      .moveTask({ boardId: 'b1', taskId: 't', sectionId: null })
      .catch(() => undefined)

    expect(s.onUnauthorized).not.toHaveBeenCalled()
  })

  it('rejects when Tasks cannot be reached', async () => {
    global.fetch = jest.fn(() =>
      Promise.reject(new TypeError('Failed to fetch'))
    ) as never

    await expect(
      tasksOf().moveTask({ boardId: 'b1', taskId: 't', sectionId: null })
    ).rejects.toBeInstanceOf(Error)
  })

  it('rejects, and asks nothing, without the address of Tasks', async () => {
    const { calls } = tasksAnswers(() => noContent())

    await expect(
      tasksOf(null).moveTask({ boardId: 'b1', taskId: 't', sectionId: null })
    ).rejects.toBeInstanceOf(Error)
    expect(calls).toEqual([])
  })

  it('rejects, and asks nothing, when the reader is not signed in', async () => {
    const { calls } = tasksAnswers(() => noContent())

    await expect(
      tasksOf(TASKS, session(null)).setAssignees({
        boardId: 'b1',
        taskId: 't',
        userIds: []
      })
    ).rejects.toBeInstanceOf(Error)
    expect(calls).toEqual([])
  })
})

describe('TwakeTasks shares the reads of a board', () => {
  /**
   * A Tasks whose answers to the reads of the board wait for `release`: each
   * is the board as it was when the request arrived. Writes answer at once.
   */
  function slowTasks(): {
    played: ReturnType<typeof playedTasks>
    release: () => void
  } {
    const played = playedTasks()
    const base = global.fetch
    const waiting: (() => void)[] = []
    global.fetch = jest.fn(
      async (input: string | URL | Request, init?: RequestInit) => {
        const answered = await base(input, init)
        const isRead =
          (input instanceof Request ? input.url : input.toString()) ===
            BOARD_URL('b1') && (init?.method ?? 'GET') === 'GET'
        if (isRead)
          await new Promise<void>(resolve => {
            waiting.push(resolve)
          })
        return answered
      }
    ) as never
    return {
      played,
      release: () => {
        waiting.splice(0).forEach(resolve => {
          resolve()
        })
      }
    }
  }

  it('makes one request for two cards of one board read together', async () => {
    const { played, release } = slowTasks()
    const tasks = tasksOf()

    const both = Promise.all([
      tasks.readTask(REF),
      tasks.readTask({ ...REF, key: 'CHAT-1' })
    ])
    await flush()
    release()

    const [first, second] = await both
    expect(first?.title).toBe('Fix the login')
    expect(second?.title).toBe('Another')
    expect(reads(played.calls)).toHaveLength(1)
  })

  it('makes one request for a card and the options of its board read together', async () => {
    const { played, release } = slowTasks()
    const tasks = tasksOf()

    const both = Promise.all([tasks.readTask(REF), tasks.readOptions('b1')])
    await flush()
    release()

    const [task, options] = await both
    expect(task).toEqual(TASK)
    expect(options).toEqual(OPTIONS)
    expect(reads(played.calls)).toHaveLength(1)
  })

  it('makes one request for each of two boards', async () => {
    const { calls } = tasksAnswers(({ url }) =>
      json(200, boardOf({ id: url.split('/').at(-1) }))
    )
    const tasks = tasksOf()

    await Promise.all([
      tasks.readTask({ boardId: 'b1', key: 'CHAT-12' }),
      tasks.readTask({ boardId: 'b2', key: 'CHAT-12' })
    ])

    expect(calls.map(({ url }) => url).sort()).toEqual([
      BOARD_URL('b1'),
      BOARD_URL('b2')
    ])
  })

  it('keeps nothing once the request ends: the next read asks again', async () => {
    const { calls } = tasksAnswers(() => json(200, boardOf()))
    const tasks = tasksOf()

    await tasks.readTask(REF)
    await tasks.readTask(REF)
    await tasks.readOptions('b1')

    expect(calls).toHaveLength(3)
  })

  it('does not remember a failed read', async () => {
    let status = 500
    const { calls } = tasksAnswers(() =>
      status === 200 ? json(200, boardOf()) : json(status)
    )
    const tasks = tasksOf()

    expect(await tasks.readTask(REF)).toBeNull()
    await expect(tasks.readOptions('b1')).rejects.toBeInstanceOf(Error)
    status = 200

    expect(await tasks.readTask(REF)).toEqual(TASK)
    expect(calls).toHaveLength(3)
  })

  it('does not remember a read that could not reach Tasks', async () => {
    let down = true
    const { calls } = tasksAnswers(() => json(200, boardOf()))
    const working = global.fetch
    global.fetch = jest.fn(
      (input: string | URL | Request, init?: RequestInit) =>
        down
          ? Promise.reject(new TypeError('Failed to fetch'))
          : working(input, init)
    ) as never
    const tasks = tasksOf()

    expect(await tasks.readTask(REF)).toBeNull()
    down = false

    expect(await tasks.readTask(REF)).toEqual(TASK)
    expect(calls).toHaveLength(1)
  })

  it('gives every sharer of a failed request its failure', async () => {
    tasksAnswers(() => json(500))
    const tasks = tasksOf()

    const [task, options] = await Promise.allSettled([
      tasks.readTask(REF),
      tasks.readOptions('b1')
    ])

    expect(task).toEqual({ status: 'fulfilled', value: null })
    expect(options.status).toBe('rejected')
  })

  it.each([
    ['accepted', true],
    ['refused', false]
  ])(
    'never reuses a read started before the end of a write that is %s',
    async (_, accepted) => {
      const { played, release } = slowTasks()
      const tasks = tasksOf()
      const before = tasks.readTask(REF)
      await flush()

      const write = tasks.moveTask({
        boardId: 'b1',
        taskId: 't-12',
        sectionId: accepted ? 's-review' : 's-elsewhere'
      })
      await write.then(
        () => undefined,
        () => undefined
      )
      const after = tasks.readTask(REF)
      await flush()
      release()

      await before
      expect(reads(played.calls)).toHaveLength(2)
      expect((await after)?.sectionId).toBe(
        accepted ? 's-review' : 's-progress'
      )
    }
  )

  it('shares again the reads that start after a write', async () => {
    const { played, release } = slowTasks()
    const tasks = tasksOf()
    const before = tasks.readTask(REF)
    await flush()
    await tasks.setAssignees({ boardId: 'b1', taskId: 't-12', userIds: [] })

    const both = Promise.all([tasks.readTask(REF), tasks.readOptions('b1')])
    await flush()
    release()
    await Promise.all([before, both])

    expect(reads(played.calls)).toHaveLength(2)
  })
})
