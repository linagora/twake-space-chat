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
  readonly shown: { title: string; body: string; tag: string }[] = []
  sounds = 0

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

  show(notice: { title: string; body: string; tag: string }): void {
    this.shown.push({ title: notice.title, body: notice.body, tag: notice.tag })
  }

  playSound(): void {
    this.sounds += 1
  }
}
