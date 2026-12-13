import { type TwakeOidcSession } from '@/adapters/oidc/TwakeOidcSession'
import {
  type TaskReader,
  type TaskSummary
} from '@/application/ports/TaskReader'

const isText = (value: unknown): value is string => typeof value === 'string'
const textOrNull = (value: unknown): string | null =>
  isText(value) ? value : null

/** The assignees, whatever else the answer holds: those with a name. */
function assigneesOf(assignees: unknown): TaskSummary['assignees'] {
  if (!Array.isArray(assignees)) return []
  return assignees
    .map((who: { displayName?: unknown; userId?: unknown } | null) => ({
      displayName: who?.displayName,
      userId: who?.userId
    }))
    .filter((who): who is { displayName: string; userId: unknown } =>
      isText(who.displayName)
    )
    .map(({ displayName, userId }) => ({
      displayName,
      userId: textOrNull(userId)
    }))
}

const estimateOf = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : null

/**
 * An edit needs the id of the task, and a name and a user id for every
 * assignee: their list is sent whole, one left out would be removed. Else,
 * as with an older Tasks, the card is read only.
 */
const mayEdit = (
  answer: Record<string, unknown>,
  assignees: TaskSummary['assignees']
): boolean =>
  answer.canEdit === true &&
  isText(answer.id) &&
  Array.isArray(answer.assignees) &&
  assignees.length === answer.assignees.length &&
  assignees.every(({ userId }) => userId !== null)

/** The answer of Tasks, read as untrusted: a task, or null for any other shape. */
function readSummary(body: unknown): TaskSummary | null {
  if (typeof body !== 'object' || body === null) return null
  const answer = body as Record<string, unknown>
  const { key, title, done } = answer
  if (!isText(key) || !isText(title) || typeof done !== 'boolean') return null
  const assignees = assigneesOf(answer.assignees)
  const canEdit = mayEdit(answer, assignees)
  return {
    key,
    title,
    status: textOrNull(answer.status),
    done,
    assignees,
    dueDate: textOrNull(answer.dueDate),
    id: textOrNull(answer.id),
    sectionId: textOrNull(answer.sectionId),
    estimate: estimateOf(answer.estimate),
    canEdit,
    canMove: canEdit && answer.canMove === true
  }
}

/**
 * Twake Tasks, read with the access token of the Twake SSO of the reader
 * (`GET {tasksUrl}/api/boards/{boardId}/task?key={key}`): from their own
 * browser, never through the homeserver.
 *
 * How it works: any failure (no address, no token, network, a status that is
 * not 2xx, an answer of another shape) is null, so a card simply does not
 * show. A 401 never calls `onUnauthorized`: a card must not send the reader
 * to sign in.
 *
 * Used by: wireChatApp.
 */
export class TwakeTaskReader implements TaskReader {
  readonly #tasksUrl: string | null
  readonly #session: Pick<TwakeOidcSession, 'getAuthorizationHeader'>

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
    const authorization = await this.#session.getAuthorizationHeader()
    if (!this.#tasksUrl || !authorization) return null
    const url = `${this.#tasksUrl}/api/boards/${encodeURIComponent(boardId)}/task?key=${encodeURIComponent(key)}`
    try {
      const response = await fetch(url, { headers: { authorization } })
      return response.ok ? readSummary(await response.json()) : null
      // eslint-disable-next-line no-restricted-syntax -- expected: Tasks unreachable or not JSON, no card
    } catch {
      return null
    }
  }
}
