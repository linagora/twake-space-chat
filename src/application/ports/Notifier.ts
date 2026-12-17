import {
  type BrowserPermission,
  type NotificationPreferences
} from '@/domain/notifications'

export interface Notifier {
  fetchPermission(): BrowserPermission
  savePermissionRequest(): Promise<BrowserPermission>
  fetchPreferences(): NotificationPreferences
  savePreferences(preferences: NotificationPreferences): void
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
  }): void
  subscribeToOpen(
    listener: (roomId: string, isAnswer: boolean) => void
  ): () => void
  close(tag: string): void
  playSound(): void
  startRing(): () => void
}
