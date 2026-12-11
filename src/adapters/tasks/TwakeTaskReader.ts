import { type TwakeOidcSession } from '@/adapters/oidc/TwakeOidcSession'
import {
  type TaskReader,
  type TaskSummary
} from '@/application/ports/TaskReader'

const isText = (value: unknown): value is string => typeof value === 'string'

/** The names of the assignees, whatever else the answer holds. */
function namesOf(assignees: unknown): TaskSummary['assignees'] {
  if (!Array.isArray(assignees)) return []
  return assignees
    .map((who: { displayName?: unknown } | null) => who?.displayName)
    .filter(isText)
    .map(displayName => ({ displayName }))
}

/** The answer of Tasks, read as untrusted: a task, or null for any other shape. */
function readSummary(body: unknown): TaskSummary | null {
  if (typeof body !== 'object' || body === null) return null
  const { key, title, status, done, assignees, dueDate } = body as Record<
    string,
    unknown
  >
  if (!isText(key) || !isText(title) || typeof done !== 'boolean') return null
  return {
    key,
    title,
    status: isText(status) ? status : null,
    done,
    assignees: namesOf(assignees),
    dueDate: isText(dueDate) ? dueDate : null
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
