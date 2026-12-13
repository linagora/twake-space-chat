// The adapter of the edits of the card of a task: Twake Tasks asked with the
// access token of the Twake SSO of the reader, from their own browser. The
// routes are those of Tasks (base `{tasksUrl}/api`, Bearer token):
// `GET /boards/{boardId}/task/options` -> 200 `{ sections: [{ id, name }]
// in board order, members: [{ userId, displayName }] }`;
// `POST /boards/{boardId}/tasks/{taskId}/move` `{ sectionId: uuid | null }`
// -> 204; `PUT /boards/{boardId}/tasks/{taskId}/assignees` `{ userIds }`
// -> 204. Every failure rejects: the card puts the old value back.
import { type TaskOptions } from '@/application/ports/TaskEditor'
import { describeTaskEditorContract } from '@/application/ports/contracts/TaskEditor.contract'

import { TwakeTaskEditor } from './TwakeTaskEditor'
import { TwakeTaskReader } from './TwakeTaskReader'

const TASKS = 'https://tasks.twake.test'
const API = `${TASKS}/api/boards`
const OPTIONS_URL = (boardId: string): string =>
  `${API}/${boardId}/task/options`
const MOVE_URL = (boardId: string, taskId: string): string =>
  `${API}/${boardId}/tasks/${taskId}/move`
const ASSIGN_URL = (boardId: string, taskId: string): string =>
  `${API}/${boardId}/tasks/${taskId}/assignees`

const OPTIONS: TaskOptions = {
  sections: [
    { id: 's-todo', name: 'To do' },
    { id: 's-progress', name: 'In progress' }
  ],
  members: [
    { userId: 'u-alice', displayName: 'Alice Martin' },
    { userId: 'u-bob', displayName: 'Bob Durand' }
  ]
}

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
  // An edit must never send the reader back to sign in
  onUnauthorized: jest.fn(() => Promise.resolve(false))
})

interface Call {
  url: string
  init: RequestInit | undefined
}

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

const editorOf = (
  tasksUrl: string | null = TASKS,
  s: FakeSession = session()
): TwakeTaskEditor => new TwakeTaskEditor(tasksUrl, s)

// What the card sends is always a JSON text
const textOf = (init: RequestInit | undefined): string =>
  typeof init?.body === 'string' ? init.body : 'null'
const bodyOf = (call: Call | undefined): unknown =>
  JSON.parse(textOf(call?.init))
const headerOf = (call: Call | undefined, name: string): string | null =>
  new Headers(call?.init?.headers).get(name)

describe('TwakeTaskEditor as TaskEditor', () => {
  describeTaskEditorContract(() => {
    // The task of Tasks, which its own routes change
    const task = {
      key: 'CHAT-12',
      title: 'Fix the login',
      status: 'To do' as string | null,
      done: false,
      assignees: [{ displayName: 'Bob Durand', userId: 'u-bob' }],
      dueDate: null,
      id: 't-12',
      sectionId: 's-todo' as string | null,
      estimate: null,
      canEdit: true,
      canMove: true
    }
    tasksAnswers(({ url, init }) => {
      const method = init?.method ?? 'GET'
      if (url.startsWith(`${API}/secret/`)) return json(403)
      if (url === OPTIONS_URL('b1')) return json(200, OPTIONS)
      if (url === `${API}/b1/task?key=CHAT-12`) return json(200, task)
      if (url === MOVE_URL('b1', 't-12') && method === 'POST') {
        const { sectionId } = JSON.parse(textOf(init)) as {
          sectionId: string | null
        }
        const section = OPTIONS.sections.find(s => s.id === sectionId)
        if (sectionId !== null && !section) return json(400)
        task.sectionId = sectionId
        task.status = section?.name ?? null
        return noContent()
      }
      if (url === ASSIGN_URL('b1', 't-12') && method === 'PUT') {
        const { userIds } = JSON.parse(textOf(init)) as { userIds: string[] }
        const members = userIds.map(id =>
          OPTIONS.members.find(m => m.userId === id)
        )
        if (members.some(m => !m)) return json(400)
        task.assignees = members.flatMap(m => (m ? [m] : []))
        return noContent()
      }
      return json(404)
    })
    const reader = new TwakeTaskReader(TASKS, session())
    return Promise.resolve({
      port: editorOf(),
      board: { boardId: 'b1', taskId: 't-12', options: OPTIONS },
      forbiddenBoardId: 'secret',
      foreignSectionId: 's-elsewhere',
      strangerUserId: 'u-stranger',
      readBack: async () => {
        const read = await reader.readTask({ boardId: 'b1', key: 'CHAT-12' })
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

describe('TwakeTaskEditor', () => {
  it('reads the options of the board with the token of the SSO', async () => {
    const { calls } = tasksAnswers(() => json(200, OPTIONS))

    await editorOf().readOptions('b1')

    expect(calls).toHaveLength(1)
    expect(calls[0]?.url).toBe(OPTIONS_URL('b1'))
    expect(calls[0]?.init?.method ?? 'GET').toBe('GET')
    expect(headerOf(calls[0], 'authorization')).toBe('Bearer sso-access')
  })

  it('moves a task by one POST of its section, as JSON', async () => {
    const { calls } = tasksAnswers(() => noContent())

    await editorOf().moveTask({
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

    await editorOf().moveTask({
      boardId: 'b1',
      taskId: 't-12',
      sectionId: null
    })

    expect(bodyOf(calls[0])).toEqual({ sectionId: null })
  })

  it('sets the assignees by one PUT of the whole list, as JSON', async () => {
    const { calls } = tasksAnswers(() => noContent())

    await editorOf().setAssignees({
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

    await editorOf().moveTask({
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

    await editorOf().setAssignees({ boardId: 'b1', taskId: 't', userIds: [] })

    expect(calls.map(({ url }) => new URL(url).origin)).toEqual([TASKS])
  })

  it('drops the options it cannot read, and keeps the others', async () => {
    tasksAnswers(() =>
      json(200, {
        sections: [{ id: 's1', name: 'To do' }, { id: 2 }, null, {}],
        members: [{ userId: 'u1', displayName: 'Alice' }, { userId: 'u2' }, 'x']
      })
    )

    expect(await editorOf().readOptions('b1')).toEqual({
      sections: [{ id: 's1', name: 'To do' }],
      members: [{ userId: 'u1', displayName: 'Alice' }]
    })
  })

  it.each([
    ['not JSON', new Response('<html>login</html>', { status: 200 })],
    ['a list', json(200, [])],
    ['no sections', json(200, { members: [] })],
    ['no members', json(200, { sections: [] })]
  ])('rejects options that are %s', async (_, answer) => {
    tasksAnswers(() => answer.clone())

    await expect(editorOf().readOptions('b1')).rejects.toThrow()
  })

  it.each([400, 401, 403, 404, 409, 500, 503])(
    'rejects every call when Tasks answers %i',
    async status => {
      tasksAnswers(() => json(status))
      const editor = editorOf()

      await expect(editor.readOptions('b1')).rejects.toBeInstanceOf(Error)
      await expect(
        editor.moveTask({ boardId: 'b1', taskId: 't', sectionId: null })
      ).rejects.toBeInstanceOf(Error)
      await expect(
        editor.setAssignees({ boardId: 'b1', taskId: 't', userIds: [] })
      ).rejects.toBeInstanceOf(Error)
    }
  )

  it('never sends the reader back to sign in because of an edit', async () => {
    tasksAnswers(() => json(401))
    const s = session()

    await editorOf(TASKS, s)
      .moveTask({ boardId: 'b1', taskId: 't', sectionId: null })
      .catch(() => undefined)

    expect(s.onUnauthorized).not.toHaveBeenCalled()
  })

  it('rejects when Tasks cannot be reached', async () => {
    global.fetch = jest.fn(() =>
      Promise.reject(new TypeError('Failed to fetch'))
    ) as never

    await expect(
      editorOf().moveTask({ boardId: 'b1', taskId: 't', sectionId: null })
    ).rejects.toBeInstanceOf(Error)
  })

  it('rejects, and asks nothing, without the address of Tasks', async () => {
    const { calls } = tasksAnswers(() => noContent())

    await expect(editorOf(null).readOptions('b1')).rejects.toBeInstanceOf(Error)
    expect(calls).toEqual([])
  })

  it('rejects, and asks nothing, when the reader is not signed in', async () => {
    const { calls } = tasksAnswers(() => noContent())

    await expect(
      editorOf(TASKS, session(null)).setAssignees({
        boardId: 'b1',
        taskId: 't',
        userIds: []
      })
    ).rejects.toBeInstanceOf(Error)
    expect(calls).toEqual([])
  })
})
