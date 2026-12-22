import { type OutgoingMessageOptions } from '@/application/ports/ChatRepository'
import {
  type ScheduledMessages,
  type ScheduleMessageError,
  type ScheduleMessageResult,
  type ScheduledMessageError
} from '@/application/ports/ScheduledMessages'
import { type Result } from '@/domain/result'
import { type ScheduledMessage } from '@/domain/scheduledMessage'

export class InMemoryScheduledMessages implements ScheduledMessages {
  scheduled: ScheduledMessage[] = []
  readonly delivered: ScheduledMessage[] = []
  readonly cancelled: string[] = []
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
      isSupported?: boolean
      encryptedRoomIds?: readonly string[]
      maxDelayMs?: number
    } = {}
  ) {}

  seed(message: Omit<ScheduledMessage, 'id'> & { id?: string }): string {
    const id = message.id ?? this.nextId()
    this.scheduled.push({ ...message, id })
    return id
  }

  deliver(id: string): void {
    this.take(id, this.delivered)
  }

  failSchedulingWith(error: ScheduleMessageError, maxDelayMs?: number): void {
    this.scheduleFailure = { error, ...(maxDelayMs ? { maxDelayMs } : {}) }
  }

  failUpdatingWith(error: ScheduledMessageError): void {
    this.updateFailure = error
  }

  failListing(times = 1): void {
    this.listFailures = times
  }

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
