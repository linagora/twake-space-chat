import { type Notifier } from '@/application/ports/Notifier'
import {
  type BrowserPermission,
  type NotificationPreferences
} from '@/domain/notifications'

export class InMemoryNotifier implements Notifier {
  permission: BrowserPermission = 'default'
  /** The answer of the user to the next permission request. */
  answer: BrowserPermission = 'granted'
  preferences: NotificationPreferences = {
    browser: true,
    sound: false,
    showText: true
  }
  readonly shown: {
    title: string
    body: string
    tag: string
    spaceId?: string
    silent?: boolean
    answerLabel?: string
    declineLabel?: string
    ring?: { eventId: string; until: number }
  }[] = []
  sounds = 0
  readonly #openListeners = new Set<
    (roomId: string, isAnswer: boolean) => void
  >()

  fetchPermission(): BrowserPermission {
    return this.permission
  }

  savePermissionRequest(): Promise<BrowserPermission> {
    this.permission = this.answer
    return Promise.resolve(this.permission)
  }

  fetchPreferences(): NotificationPreferences {
    return this.preferences
  }

  savePreferences(preferences: NotificationPreferences): void {
    this.preferences = preferences
  }

  show(notice: {
    title: string
    body: string
    tag: string
    roomId: string
    spaceId?: string
    silent?: boolean
    answerLabel?: string
    declineLabel?: string
    ring?: { eventId: string; until: number }
  }): void {
    this.shown.push({
      title: notice.title,
      body: notice.body,
      tag: notice.tag,
      ...(notice.spaceId === undefined ? {} : { spaceId: notice.spaceId }),
      ...(notice.silent ? { silent: true } : {}),
      ...(notice.answerLabel === undefined
        ? {}
        : { answerLabel: notice.answerLabel }),
      ...(notice.declineLabel === undefined
        ? {}
        : { declineLabel: notice.declineLabel }),
      ...(notice.ring === undefined ? {} : { ring: notice.ring })
    })
  }

  subscribeToOpen(
    listener: (roomId: string, isAnswer: boolean) => void
  ): () => void {
    this.#openListeners.add(listener)
    return () => {
      this.#openListeners.delete(listener)
    }
  }

  /** The user clicks a notification of that room. */
  emitOpen(roomId: string, isAnswer = false): void {
    this.#openListeners.forEach(listener => {
      listener(roomId, isAnswer)
    })
  }

  close(tag: string): void {
    const index = this.shown.findIndex(notice => notice.tag === tag)
    if (index >= 0) this.shown.splice(index, 1)
  }

  playSound(): void {
    this.sounds += 1
  }

  isRinging = false

  startRing(): () => void {
    this.isRinging = true
    return () => {
      this.isRinging = false
    }
  }
}
