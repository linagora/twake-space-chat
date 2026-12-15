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

import { readDoNotDisturb, writeDoNotDisturb } from './doNotDisturbField'
import {
  inParallel,
  isDue,
  KEEP_ONLINE_EVERY,
  POLL_MS,
  UNFOCUSED_EVERY,
  watchedPeople,
  type Watch
} from './presencePolling'
import { matrixRetryAfterMs } from './retryAfter'
import { shareInFlight } from './shareInFlight'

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
    isDoNotDisturb: false,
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
  isDoNotDisturb: boolean
}

function sameSeen(
  known: Seen,
  status: string | null,
  state: PresenceState
): boolean {
  return (
    status === known.status &&
    state.isOnline === known.isOnline &&
    state.isAway === known.isAway &&
    state.isDoNotDisturb === known.isDoNotDisturb
  )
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
  /** The status saved here, and how many were: a reading started before one is out of date. */
  #saved: string | null = null
  #saves = 0
  readonly #reading = new Map<string, Promise<PresenceContent | null>>()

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
    return () => {
      this.#focused -= 1
    }
  }

  async #run(signal: AbortSignal): Promise<void> {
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
    if (this.#shown.has(userId)) this.#readAt.set(userId, Date.now())
    const content = await this.#read(userId)
    if (!content || !this.#shown.has(userId)) return
    const known = this.#seen.get(userId)
    const state = await this.#stateOf(userId, content)
    const status = toStatus(content)
    if (!this.#shown.has(userId)) return
    if (known && sameSeen(known, status, state)) return
    this.#seen.set(userId, { status, ...state })
    for (const listener of this.#listeners) {
      listener(userId, status, state)
    }
  }

  /**
   * Online again, with the status the server holds (another device may have
   * changed it): a PUT without it clears it. A status saved here while the
   * read is on its way, or not taken yet (429), is the one sent.
   */
  async #keepOnline(): Promise<void> {
    const userId = this.#client.getUserId()
    if (userId === null) return
    const saves = this.#saves
    const content = await this.#read(userId)
    if (!content) return
    const stale = saves !== this.#saves || this.#pending !== null
    await this.#send(stale ? this.#saved : toStatus(content)).catch(
      () => undefined
    )
  }

  async #read(userId: string): Promise<PresenceContent | null> {
    try {
      return await this.#client.getPresence(userId)
    } catch {
      // Presence off on the server, or a person it does not share
      return null
    }
  }

  #readShown(userId: string): Promise<PresenceContent | null> {
    return shareInFlight(this.#reading, userId, () => this.#readNow(userId))
  }

  /** Read where the person is shown (one GET for a status and a presence at once, `#readShown`). */
  async #readNow(userId: string): Promise<PresenceContent | null> {
    if (this.#shown.has(userId)) this.#readAt.set(userId, Date.now())
    const content = await this.#read(userId)
    if (this.#shown.has(userId)) {
      this.#seen.set(
        userId,
        content
          ? {
              status: toStatus(content),
              ...(await this.#stateOf(userId, content))
            }
          : {
              status: null,
              isOnline: false,
              isAway: false,
              isDoNotDisturb: false
            }
      )
    }
    return content
  }

  /** The moon is read for a person away alone: one more GET for them only. */
  async #stateOf(
    userId: string,
    content: PresenceContent
  ): Promise<PresenceState> {
    const state = toPresenceState(content)
    if (!state.isAway) return state
    return {
      ...state,
      isDoNotDisturb: await readDoNotDisturb(this.#client, userId)
    }
  }

  async fetchStatus(userId: string): Promise<string | null> {
    const content = await this.#readShown(userId)
    return content ? toStatus(content) : null
  }

  async fetchPresence(userId: string): Promise<PresenceState | null> {
    const content = await this.#readShown(userId)
    return content ? this.#stateOf(userId, content) : null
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
    const userId = this.#client.getUserId()
    const content = userId === null ? null : await this.#read(userId)
    // A PUT without status_msg clears it: send the one read
    return this.#put(content ? toStatus(content) : null)
  }

  async syncDoNotDisturb(isOn: boolean): Promise<void> {
    const wasDnd = this.#preset === 'dnd'
    if (isOn) this.#preset = 'dnd'
    else if (wasDnd) this.#preset = 'available'
    if (isOn || wasDnd) await this.savePreset(this.#preset)
    await writeDoNotDisturb(this.#client, isOn)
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
    this.#saved = text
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
    const content = userId === null ? null : await this.#read(userId)
    if (userId === null || !content) return
    const status = toStatus(content)
    const state = await this.#stateOf(userId, content)
    for (const listener of this.#listeners) listener(userId, status, state)
  }
}

function isRateLimited(error: unknown): boolean {
  return error instanceof MatrixError && error.errcode === 'M_LIMIT_EXCEEDED'
}
