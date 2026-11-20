import { MatrixError, type MatrixClient } from 'matrix-js-sdk'

import { wait } from '@/adapters/http'
import {
  type Presence,
  type PresenceState,
  type SaveStatusError,
  type StatusListener
} from '@/application/ports/Presence'
import { type Result } from '@/domain/result'
import { presenceOfPreset, type StatusPreset } from '@/domain/text'

import {
  inParallel,
  isDue,
  KEEP_ONLINE_EVERY,
  OWN_FRESH_MS,
  OWN_REREAD_MS,
  POLL_MS,
  UNFOCUSED_EVERY,
  watchedPeople,
  type Watch
} from './presencePolling'
import { matrixRetryAfterMs } from './retryAfter'

const MAX_RETRY_WAIT_MS = 10_000
const MAX_RETRIES = 3

interface PresenceContent {
  status_msg?: unknown
  presence?: unknown
  currently_active?: unknown
  last_active_ago?: unknown
}

function toStatus(content: PresenceContent): string | null {
  const status = content.status_msg
  return typeof status === 'string' && status.trim() !== '' ? status : null
}

// `last_active_ago` is relative to the answer: fixed to a date on receipt
function toPresenceState(content: PresenceContent): PresenceState {
  return {
    isOnline:
      content.presence === 'online' || content.currently_active === true,
    isAway: content.presence === 'unavailable',
    lastActiveAt:
      typeof content.last_active_ago === 'number'
        ? Date.now() - content.last_active_ago
        : null
  }
}

/** What was last read of a person shown: a change of either is told. */
interface Seen {
  status: string | null
  isOnline: boolean
  isAway: boolean
}

/**
 * The status of D54 is the `status_msg` of Matrix presence
 * (`GET/PUT /presence/{userId}/status`), as Element and Tchap show it.
 */
export class MatrixPresence implements Presence {
  readonly #client: MatrixClient

  constructor(client: MatrixClient) {
    this.#client = client
  }

  readonly #listeners = new Set<StatusListener>()
  /** The people on screen, by how many screens show them: the last shown last. */
  readonly #shown = new Map<string, Watch>()
  /** When each person shown was last read, by a screen or by the poll. */
  readonly #readAt = new Map<string, number>()
  /** What was last read of the people on screen. */
  readonly #seen = new Map<string, Seen>()
  #focused = 0
  #abort: AbortController | null = null
  // The preset of the user (D439), kept from one PUT to the next
  // ponytail: in memory, back to available on reload; read it from the server if users see it
  #preset: StatusPreset = 'available'
  /** The status saved and not yet taken by the server (rate limit): the last one. */
  #pending: { text: string | null } | null = null
  /**
   * The status of the user as saved here or last read: every « online » says
   * it, as Synapse rewrites status_msg on every PUT. Undefined while unread.
   */
  #kept: string | null | undefined = undefined
  #keptReadAt = -Infinity
  /** Counts the saves: a reading started before one is out of date. */
  #saves = 0

  // The page pauses it while hidden (`pausedWhileHidden`): it may run in the
  // shared worker of the tabs, which sees no page
  subscribe(listener: StatusListener): () => void {
    this.#listeners.add(listener)
    if (this.#listeners.size === 1) {
      this.#abort = new AbortController()
      void this.#run(this.#abort.signal)
    }
    return () => {
      this.#listeners.delete(listener)
      if (this.#listeners.size === 0) {
        this.#abort?.abort()
        this.#abort = null
      }
    }
  }

  subscribeShown(userId: string, options?: { priority?: boolean }): () => void {
    const priority = options?.priority === true ? 1 : 0
    const watch = this.#shown.get(userId) ?? { count: 0, priority: 0 }
    // Moved last, so that the cap keeps who was shown last
    this.#shown.delete(userId)
    this.#shown.set(userId, {
      count: watch.count + 1,
      priority: watch.priority + priority
    })
    return () => {
      const now = this.#shown.get(userId) ?? { count: 1, priority }
      if (now.count > 1) {
        this.#shown.set(userId, {
          count: now.count - 1,
          priority: now.priority - priority
        })
        return
      }
      this.#shown.delete(userId)
      this.#seen.delete(userId)
      this.#readAt.delete(userId)
    }
  }

  subscribeFocus(): () => void {
    this.#focused += 1
    // A status set on another device meanwhile: read before the next PUT
    if (
      this.#focused === 1 &&
      this.#listeners.size > 0 &&
      Date.now() - this.#keptReadAt >= OWN_FRESH_MS
    ) {
      void this.#readOwn()
    }
    return () => {
      this.#focused -= 1
    }
  }

  async #run(signal: AbortSignal): Promise<void> {
    // Visible again: what another device set meanwhile is read first
    await this.#readOwn()
    for (let tick = 0; !signal.aborted; tick += 1) {
      // Online while a tab is visible, as the /sync of other clients says
      if (tick % KEEP_ONLINE_EVERY === 0) await this.#keepOnline()
      await wait(POLL_MS)
      const focused = this.#focused > 0
      if (!focused && tick % UNFOCUSED_EVERY !== UNFOCUSED_EVERY - 1) continue
      const now = Date.now()
      const due = watchedPeople(this.#shown, this.#client.getUserId()).filter(
        id =>
          isDue(
            this.#readAt.get(id),
            now,
            focused,
            (this.#shown.get(id)?.priority ?? 0) > 0
          )
      )
      await inParallel(due, id => this.#poll(id))
    }
  }

  async #poll(userId: string): Promise<void> {
    const content = await this.#fetch(userId)
    if (!content || !this.#shown.has(userId)) return
    const known = this.#seen.get(userId)
    const state = toPresenceState(content)
    const status = toStatus(content)
    if (
      status === known?.status &&
      state.isOnline === known.isOnline &&
      state.isAway === known.isAway
    ) {
      return
    }
    this.#seen.set(userId, {
      status,
      isOnline: state.isOnline,
      isAway: state.isAway
    })
    for (const listener of this.#listeners) {
      listener(userId, status, state)
    }
  }

  /** Online again, with the status kept: a PUT without it clears it. */
  async #keepOnline(): Promise<void> {
    if (this.#client.getUserId() === null) return
    if (
      this.#kept === undefined ||
      Date.now() - this.#keptReadAt >= OWN_REREAD_MS
    ) {
      await this.#readOwn()
    }
    if (this.#kept === undefined) return
    await this.#send(this.#kept).catch(() => undefined)
  }

  async #readOwn(): Promise<void> {
    const userId = this.#client.getUserId()
    if (userId !== null) await this.#fetch(userId)
  }

  async #read(userId: string): Promise<PresenceContent | null> {
    try {
      return await this.#client.getPresence(userId)
    } catch {
      // Presence off on the server, or a person it does not share
      return null
    }
  }

  /**
   * A reading of a person: the period of the poll starts there, and the
   * status of the user is kept, unless one was saved meanwhile.
   */
  async #fetch(userId: string): Promise<PresenceContent | null> {
    const saves = this.#saves
    if (this.#shown.has(userId)) this.#readAt.set(userId, Date.now())
    const content = await this.#read(userId)
    if (content && userId === this.#client.getUserId()) {
      // A save made meanwhile, or not taken by the server yet, is newer
      if (saves === this.#saves && !this.#pending)
        this.#kept = toStatus(content)
      this.#keptReadAt = Date.now()
    }
    return content
  }

  /** Read where the person is shown: what the next readings compare with. */
  async #readShown(userId: string): Promise<PresenceContent | null> {
    const content = await this.#fetch(userId)
    if (this.#shown.has(userId)) {
      this.#seen.set(userId, {
        status: content ? toStatus(content) : null,
        isOnline: content ? toPresenceState(content).isOnline : false,
        isAway: content ? toPresenceState(content).isAway : false
      })
    }
    return content
  }

  async fetchStatus(userId: string): Promise<string | null> {
    const content = await this.#readShown(userId)
    return content ? toStatus(content) : null
  }

  async fetchPresence(userId: string): Promise<PresenceState | null> {
    const content = await this.#readShown(userId)
    return content ? toPresenceState(content) : null
  }

  async saveStatus(
    text: string | null,
    preset?: StatusPreset
  ): Promise<Result<SaveStatusError>> {
    if (preset) this.#preset = preset
    return this.#put(text)
  }

  async savePreset(preset: StatusPreset): Promise<Result<SaveStatusError>> {
    this.#preset = preset
    if (this.#kept === undefined) await this.#readOwn()
    // A PUT without status_msg clears it: send the one kept
    return this.#put(this.#kept ?? null)
  }

  /**
   * Sends the status. A status the server rate-limits (rc_presence, 429) is
   * taken as saved: it is sent again in the background once the server
   * allows it, so that the screen never waits for `retry_after` (#1255).
   * Only the last status is sent: a newer one replaces the one waiting.
   */
  async #put(text: string | null): Promise<Result<SaveStatusError>> {
    const mine = { text }
    this.#pending = mine
    this.#saves += 1
    this.#kept = text
    try {
      await this.#send(text)
      this.#pending = null
      return { ok: true }
    } catch (error) {
      if (!isRateLimited(error)) {
        this.#pending = null
        return { ok: false, error: 'request_failed' }
      }
      void this.#retryInBackground(mine, error)
      return { ok: true }
    }
  }

  #send(text: string | null): Promise<unknown> {
    // An empty status_msg clears it
    return this.#client.setPresence({
      presence: presenceOfPreset(this.#preset),
      status_msg: text ?? ''
    })
  }

  async #retryInBackground(
    mine: { text: string | null },
    first: unknown
  ): Promise<void> {
    let error = first
    for (let attempt = 0; attempt < MAX_RETRIES; attempt += 1) {
      await wait(
        Math.min(
          (error instanceof MatrixError ? matrixRetryAfterMs(error) : null) ??
            1000,
          MAX_RETRY_WAIT_MS
        )
      )
      // A newer status was saved meanwhile: it is the one that counts
      if (this.#pending !== mine) return
      try {
        await this.#send(mine.text)
        this.#pending = null
        return
      } catch (next) {
        if (!isRateLimited(next)) break
        error = next
      }
    }
    if (this.#pending === mine) {
      this.#pending = null
      await this.#tellServerStatus()
    }
  }

  /** The status could not be sent: the screens are told the real one again. */
  async #tellServerStatus(): Promise<void> {
    const userId = this.#client.getUserId()
    const content = userId === null ? null : await this.#fetch(userId)
    if (userId === null || !content) return
    const status = toStatus(content)
    const state = toPresenceState(content)
    for (const listener of this.#listeners) listener(userId, status, state)
  }
}

function isRateLimited(error: unknown): boolean {
  return error instanceof MatrixError && error.errcode === 'M_LIMIT_EXCEEDED'
}
