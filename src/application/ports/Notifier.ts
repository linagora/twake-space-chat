import {
  type BrowserPermission,
  type NotificationPreferences
} from '@/domain/notifications'

/** Tells the user, outside the page: system notifications and a sound. */
export interface Notifier {
  fetchPermission(): BrowserPermission
  /** Only on an action of the user: browsers refuse a request at load. */
  savePermissionRequest(): Promise<BrowserPermission>
  fetchPreferences(): NotificationPreferences
  savePreferences(preferences: NotificationPreferences): void
  /** `tag`: one notification per tag, so that the system shows it once. */
  show(notice: {
    title: string
    body: string
    tag: string
    roomId: string
    /**
     * The space of the room, the resource of Chat in Twake Space: Space
     * opens it on a click (D114). None for a direct conversation.
     */
    spaceId?: string
    /** No sound of the system for this one (a message sent without sound). */
    silent?: boolean
    /**
     * A ringing call: the name of its button, and it stays on screen until
     * it is closed. Only where the browser can show them.
     */
    answerLabel?: string
    /** The button that declines: only with the ring it answers. */
    declineLabel?: string
    /** The ring told, when one is known: its id, and when it ends. */
    ring?: { eventId: string; until: number }
  }): void
  /**
   * A click on a notification of this app, shown by this tab, another one or
   * the push worker (D70): the room to open, and whether its call is answered
   * (its button). Returns the function that stops.
   */
  subscribeToOpen(
    listener: (roomId: string, isAnswer: boolean) => void
  ): () => void
  /** Closes the notifications of this tag, whoever showed them. */
  close(tag: string): void
  playSound(): void
  /** Rings as a phone until the function it returns is called. */
  startRing(): () => void
}
