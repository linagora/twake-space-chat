import { type OutgoingMessageOptions } from '@/application/ports/ChatRepository'
import {
  type ScheduledMessages,
  type ScheduleMessageError,
  type ScheduleMessageResult,
  type ScheduledMessageError
} from '@/application/ports/ScheduledMessages'
import { type Result } from '@/domain/result'
import { type ScheduledMessage } from '@/domain/scheduledMessage'

/**
 * The scheduled messages as the homeserver keeps them (delayed events,
 * MSC4140): one list for the account, every room in it, read again on every
 * fetch; nothing is changed in place, a message is only added, cancelled or
 * sent now. Like the adapter it refuses an encrypted room before anything.
 */
export class InMemoryScheduledMessages implements ScheduledMessages {
  /** What the server holds, in the order it was scheduled. */
  scheduled: ScheduledMessage[] = []
  /** Sent now or delivered by the server: gone from the list. */
  readonly delivered: ScheduledMessage[] = []
  /** Every id that was cancelled. */
  readonly cancelled: string[] = []
  /** How many times the list was read. */
  listReads = 0
  private lastId = 0
  private scheduleFailure: {
    error: ScheduleMessageError
    maxDelayMs?: number
  } | null = null
  private updateFailure: ScheduledMessageError | null = null
  private listFailures = 0
  private held: Promise<void> | null = null

  constructor(
    private readonly options: {
      /** False: a homeserver without delayed events. */
      isSupported?: boolean
      encryptedRoomIds?: readonly string[]
      /** The longest delay the server takes; none by default. */
      maxDelayMs?: number
    } = {}
  ) {}

  /** A message already on the server, scheduled from another device. */
  seed(message: Omit<ScheduledMessage, 'id'> & { id?: string }): string {
    const id = message.id ?? this.nextId()
    this.scheduled.push({ ...message, id })
    return id
  }

  /** The server sends it at its time: it leaves the list. */
  deliver(id: string): void {
    this.take(id, this.delivered)
  }

  /** The next schedule is refused by the server. */
  failSchedulingWith(error: ScheduleMessageError, maxDelayMs?: number): void {
    this.scheduleFailure = { error, ...(maxDelayMs ? { maxDelayMs } : {}) }
  }

  /** The next cancel or send now is refused by the server. */
  failUpdatingWith(error: ScheduledMessageError): void {
    this.updateFailure = error
  }

  /** The next reads of the list fail (network). */
  failListing(times = 1): void {
    this.listFailures = times
  }

  /** The reads of the list wait until the function returned is called. */
  holdListing(): () => void {
    let release = (): void => undefined
    this.held = new Promise<void>(resolve => {
      release = resolve
    })
    return () => {
      this.held = null
      release()
    }
  }

  fetchCanSchedule(): Promise<boolean> {
    return Promise.resolve(this.options.isSupported !== false)
  }

  saveScheduledMessage(
    roomId: string,
    text: string,
    sendAt: number,
    options: OutgoingMessageOptions = {}
  ): Promise<ScheduleMessageResult> {
    return Promise.resolve(this.schedule(roomId, text, sendAt, options))
  }

  fetchScheduledMessages(): Promise<readonly ScheduledMessage[]> {
    this.listReads += 1
    if (this.listFailures > 0) {
      this.listFailures -= 1
      return Promise.reject(new Error('Network error'))
    }
    const read = (): readonly ScheduledMessage[] =>
      this.scheduled.map(message => ({ ...message }))
    return this.held ? this.held.then(read) : Promise.resolve(read())
  }

  cancelScheduledMessage(id: string): Promise<Result<ScheduledMessageError>> {
    const result = this.take(id, null)
    if (result.ok) this.cancelled.push(id)
    return Promise.resolve(result)
  }

  sendScheduledMessageNow(id: string): Promise<Result<ScheduledMessageError>> {
    return Promise.resolve(this.take(id, this.delivered))
  }

  private schedule(
    roomId: string,
    text: string,
    sendAt: number,
    options: OutgoingMessageOptions
  ): ScheduleMessageResult {
    if (this.options.isSupported === false) {
      return { ok: false, error: 'unsupported' }
    }
    if (this.options.encryptedRoomIds?.includes(roomId)) {
      return { ok: false, error: 'encrypted_room' }
    }
    const failure = this.scheduleFailure
    this.scheduleFailure = null
    if (failure) return { ok: false, ...failure }
    const { maxDelayMs } = this.options
    if (maxDelayMs !== undefined && sendAt - Date.now() > maxDelayMs) {
      return { ok: false, error: 'delay_too_long', maxDelayMs }
    }
    const id = this.nextId()
    this.scheduled.push({
      id,
      roomId,
      text,
      sendAt,
      replyToId: options.replyToId ?? null,
      mentions: options.mentions ?? []
    })
    return { ok: true, id }
  }

  private take(
    id: string,
    into: ScheduledMessage[] | null
  ): Result<ScheduledMessageError> {
    const failure = this.updateFailure
    this.updateFailure = null
    if (failure) return { ok: false, error: failure }
    const found = this.scheduled.find(message => message.id === id)
    if (!found) return { ok: false, error: 'not_found' }
    this.scheduled = this.scheduled.filter(message => message.id !== id)
    into?.push(found)
    return { ok: true }
  }

  private nextId(): string {
    this.lastId += 1
    return `delay-${String(this.lastId)}`
  }
}
