import { type Notifier } from '@/application/ports/Notifier'
import {
  type BrowserPermission,
  type NotificationPreferences
} from '@/domain/notifications'

const PREFERENCES_KEY = 'twake-chat.notifications'
const DEFAULT_PREFERENCES: NotificationPreferences = {
  browser: false,
  sound: false,
  showText: true
}

/**
 * System notifications through the Notification API, a short sound through
 * Web Audio (no file to host), preferences in the storage of this device.
 */
export class BrowserNotifier implements Notifier {
  readonly #storage: Storage
  #audio: AudioContext | null = null

  constructor(storage: Storage) {
    this.#storage = storage
  }

  fetchPermission(): BrowserPermission {
    return 'Notification' in window ? Notification.permission : 'unsupported'
  }

  async savePermissionRequest(): Promise<BrowserPermission> {
    if (!('Notification' in window)) return 'unsupported'
    return Notification.requestPermission()
  }

  fetchPreferences(): NotificationPreferences {
    try {
      const stored: unknown = JSON.parse(
        this.#storage.getItem(PREFERENCES_KEY) ?? 'null'
      )
      if (typeof stored === 'object' && stored !== null) {
        const { browser, sound, showText } = stored as Record<string, unknown>
        return {
          browser: browser === true,
          sound: sound === true,
          // Shown unless the user chose otherwise (older saves have no value)
          showText: showText !== false
        }
      }
    } catch {
      // A broken value: the defaults
    }
    return DEFAULT_PREFERENCES
  }

  savePreferences(preferences: NotificationPreferences): void {
    this.#storage.setItem(PREFERENCES_KEY, JSON.stringify(preferences))
  }

  show(notice: {
    title: string
    body: string
    tag: string
    onClick: () => void
  }): void {
    if (this.fetchPermission() !== 'granted') return
    const notification = new Notification(notice.title, {
      body: notice.body,
      tag: notice.tag
    })
    notification.onclick = () => {
      window.focus()
      notice.onClick()
      notification.close()
    }
  }

  playSound(): void {
    // Two short notes, quiet: created on first use, after a user gesture
    this.#audio ??= new AudioContext()
    const audio = this.#audio
    const start = audio.currentTime
    ;[660, 880].forEach((frequency, index) => {
      const oscillator = audio.createOscillator()
      const gain = audio.createGain()
      oscillator.frequency.value = frequency
      gain.gain.setValueAtTime(0.08, start + index * 0.12)
      gain.gain.exponentialRampToValueAtTime(0.001, start + index * 0.12 + 0.1)
      oscillator.connect(gain).connect(audio.destination)
      oscillator.start(start + index * 0.12)
      oscillator.stop(start + index * 0.12 + 0.1)
    })
  }
}
