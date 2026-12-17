import { type TwakeOidcSession } from '@/adapters/oidc/TwakeOidcSession'
import {
  type TaskEditor,
  type TaskOptions
} from '@/application/ports/TaskEditor'
import {
  type TaskReader,
  type TaskSummary
} from '@/application/ports/TaskReader'
import { ignoreExpected } from '@/domain/expected'

type Fields = Record<string, unknown>

const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null
const isText = (value: unknown): value is string => typeof value === 'string'
const textOrNull = (value: unknown): string | null =>
  isText(value) ? value : null

function listOf(list: unknown): Fields[] {
  if (!Array.isArray(list)) throw new Error('Tasks sent no list')
  return list.filter(isFields)
}

const peopleOf = (list: unknown): TaskSummary['assignees'] =>
  listOf(list).flatMap(({ userId, name, email }) => {
    const displayName = textOrNull(name) ?? textOrNull(email)
    return displayName === null
      ? []
      : [{ displayName, userId: textOrNull(userId) }]
  })

const sectionsOf = (board: Fields): TaskOptions['sections'] =>
  listOf(board.sections).flatMap(({ id, name }) =>
    isText(id) && isText(name) ? [{ id, name }] : []
  )

const estimateOf = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : null

const mayEdit = (
  board: Fields,
  task: Fields,
  assignees: TaskSummary['assignees']
): boolean =>
  (board.role === 'editor' || board.role === 'admin') &&
  board.archived === false &&
  assignees.length === (task.assignees as unknown[]).length &&
  assignees.every(({ userId }) => userId !== null)

function summaryOf(board: Fields, key: string): TaskSummary | null {
  const task = listOf(board.tasks).find(one => one.key === key)
  if (!task || !isText(task.id) || !isText(task.title)) return null
  const assignees = peopleOf(task.assignees)
  const sectionId = textOrNull(task.sectionId)
  const canEdit = mayEdit(board, task, assignees)
  return {
    key,
    title: task.title,
    status: sectionsOf(board).find(({ id }) => id === sectionId)?.name ?? null,
    done: isText(task.completedAt),
    assignees,
    dueDate: textOrNull(task.dueDate),
    id: task.id,
    sectionId,
    estimate: estimateOf(task.estimate),
    canEdit,
    canMove: canEdit && task.parentId === null
  }
}

export class TwakeTasks implements TaskReader, TaskEditor {
  readonly #tasksUrl: string | null
  readonly #session: Pick<TwakeOidcSession, 'getAuthorizationHeader'>
  readonly #reads = new Map<string, Promise<Fields>>()

  constructor(
    tasksUrl: string | null,
    session: Pick<TwakeOidcSession, 'getAuthorizationHeader'>
  ) {
    this.#tasksUrl = tasksUrl
    this.#session = session
  }

  async readTask({
    boardId,
    key
  }: {
    boardId: string
    key: string
  }): Promise<TaskSummary | null> {
    try {
      return summaryOf(await this.#readBoard(boardId), key)
    } catch (error) {
      ignoreExpected(
        error,
        'not a member, Tasks unreachable or another shape, no card'
      )
      return null
    }
  }

  async readOptions(boardId: string): Promise<TaskOptions> {
    const board = await this.#readBoard(boardId)
    return {
      sections: sectionsOf(board),
      members: peopleOf(board.members).flatMap(({ userId, displayName }) =>
        userId === null ? [] : [{ userId, displayName }]
      )
    }
  }

  async moveTask(args: {
    boardId: string
    taskId: string
    sectionId: string | null
  }): Promise<void> {
    await this.#write(args, 'move', 'POST', { sectionId: args.sectionId })
  }

  async setAssignees(args: {
    boardId: string
    taskId: string
    userIds: string[]
  }): Promise<void> {
    await this.#write(args, 'assignees', 'PUT', { userIds: args.userIds })
  }

  #readBoard(boardId: string): Promise<Fields> {
    const shared = this.#reads.get(boardId)
    if (shared) return shared
    const read = this.#fetchBoard(boardId).finally(() => {
      if (this.#reads.get(boardId) === read) this.#reads.delete(boardId)
    })
    this.#reads.set(boardId, read)
    return read
  }

  async #fetchBoard(boardId: string): Promise<Fields> {
    const response = await this.#ask(boardId, '')
    const board: unknown = await response.json()
    if (!isFields(board)) throw new Error('Tasks sent no board')
    return board
  }

  async #write(
    { boardId, taskId }: { boardId: string; taskId: string },
    action: string,
    method: string,
    body: unknown
  ): Promise<void> {
    try {
      await this.#ask(
        boardId,
        `/tasks/${encodeURIComponent(taskId)}/${action}`,
        { method, body: JSON.stringify(body) }
      )
    } finally {
      this.#reads.delete(boardId)
    }
  }

  async #ask(
    boardId: string,
    path: string,
    init?: { method: string; body: string }
  ): Promise<Response> {
    const authorization = await this.#session.getAuthorizationHeader()
    if (!this.#tasksUrl || !authorization)
      throw new Error('Twake Tasks is not available')
    const url = `${this.#tasksUrl}/api/boards/${encodeURIComponent(boardId)}${path}`
    const response = await fetch(url, {
      ...init,
      headers: init
        ? { authorization, 'content-type': 'application/json' }
        : { authorization }
    })
    if (!response.ok)
      throw new Error(`Twake Tasks answered ${String(response.status)}`)
    return response
  }
}
