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

export class MatrixPresence implements Presence {
  readonly #client: MatrixClient

  constructor(client: MatrixClient) {
    this.#client = client
  }

  readonly #listeners = new Set<StatusListener>()
  readonly #shown = new Map<string, Watch>()
  readonly #readAt = new Map<string, number>()
  readonly #seen = new Map<string, Seen>()
  #focused = 0
  #abort: AbortController | null = null
  #preset: StatusPreset = 'available'
  #pending: { text: string | null } | null = null
  #saved: string | null = null
  #saves = 0
  readonly #reading = new Map<string, Promise<PresenceContent | null>>()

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
      return null
    }
  }

  #readShown(userId: string): Promise<PresenceContent | null> {
    return shareInFlight(this.#reading, userId, () => this.#readNow(userId))
  }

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
    return this.#put(content ? toStatus(content) : null)
  }

  async syncDoNotDisturb(isOn: boolean): Promise<void> {
    const wasDnd = this.#preset === 'dnd'
    if (isOn) this.#preset = 'dnd'
    else if (wasDnd) this.#preset = 'available'
    if (isOn || wasDnd) await this.savePreset(this.#preset)
    await writeDoNotDisturb(this.#client, isOn)
  }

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
