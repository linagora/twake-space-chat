import { type TwakeOidcSession } from '@/adapters/oidc/TwakeOidcSession'
import {
  type TaskEditor,
  type TaskOptions
} from '@/application/ports/TaskEditor'

const isText = (value: unknown): value is string => typeof value === 'string'

/** The entries of a list that have these text fields; the others are dropped. */
function entriesOf<K extends string>(
  list: unknown,
  fields: readonly K[]
): Record<K, string>[] {
  if (!Array.isArray(list)) throw new Error('Tasks sent no list')
  return list.filter((entry): entry is Record<K, string> =>
    fields.every(field => isText((entry as Record<K, unknown> | null)?.[field]))
  )
}

/** The answer of Tasks, read as untrusted: options, or an error. */
function readOptions(body: unknown): TaskOptions {
  const { sections, members } = (body ?? {}) as Record<string, unknown>
  return {
    sections: entriesOf(sections, ['id', 'name']).map(({ id, name }) => ({
      id,
      name
    })),
    members: entriesOf(members, ['userId', 'displayName']).map(
      ({ userId, displayName }) => ({ userId, displayName })
    )
  }
}

/**
 * Twake Tasks, written with the access token of the Twake SSO of the reader
 * (base `{tasksUrl}/api/boards/{boardId}`): the options of a board for the
 * menus of a card, the section of a task (`POST tasks/{id}/move`) and its
 * assignees (`PUT tasks/{id}/assignees`), from their own browser.
 *
 * How it works: every failure (no address, no token, network, a status that
 * is not 2xx, options of another shape) rejects, so that the card puts the
 * old value back. A 401 never calls `onUnauthorized`: an edit must not send
 * the reader to sign in. Tasks must list the origin of Chat in
 * `TASK_ALLOWED_ORIGINS` and the audience of its token in
 * `OIDC_TASK_WRITE_AUDIENCES`.
 *
 * Used by: wireChatApp.
 */
export class TwakeTaskEditor implements TaskEditor {
  readonly #tasksUrl: string | null
  readonly #session: Pick<TwakeOidcSession, 'getAuthorizationHeader'>

  constructor(
    tasksUrl: string | null,
    session: Pick<TwakeOidcSession, 'getAuthorizationHeader'>
  ) {
    this.#tasksUrl = tasksUrl
    this.#session = session
  }

  async readOptions(boardId: string): Promise<TaskOptions> {
    const response = await this.#ask(boardId, '/task/options')
    return readOptions(await response.json())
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

  #write(
    { boardId, taskId }: { boardId: string; taskId: string },
    action: string,
    method: string,
    body: unknown
  ): Promise<Response> {
    return this.#ask(
      boardId,
      `/tasks/${encodeURIComponent(taskId)}/${action}`,
      { method, body: JSON.stringify(body) }
    )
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
