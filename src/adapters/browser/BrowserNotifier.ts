import { type Notifier } from '@/application/ports/Notifier'
import {
  type BrowserPermission,
  type NotificationPreferences
} from '@/domain/notifications'

const PREFERENCES_KEY = 'twake-chat.notifications'
/** What `public/push-sw.js` sends a tab on a click: open this room. */
const OPEN_ROOM = 'twake-chat.open-room'
// On by default, as the Flutter client: the permission is asked at the first
// action of the user (NotificationsWatcher, D71)
const DEFAULT_PREFERENCES: NotificationPreferences = {
  browser: true,
  sound: false,
  showText: true
}

/**
 * System notifications through the push worker or the Notification API, a
 * short sound through Web Audio (no file to host), preferences in the storage
 * of this device.
 */
export class BrowserNotifier implements Notifier {
  readonly #storage: Storage
  #audio: AudioContext | null = null
  readonly #openListeners = new Set<(roomId: string) => void>()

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
    roomId: string
  }): void {
    if (this.fetchPermission() !== 'granted') return
    void this.#show(notice).catch(() => undefined)
  }

  /**
   * Through the push worker when there is one: Chrome on Android refuses
   * `new Notification`, and the worker then sees what a tab already showed
   * (one tag per message, D70). Its clicks come back as a message.
   */
  async #show(notice: {
    title: string
    body: string
    tag: string
    roomId: string
  }): Promise<void> {
    const options = { body: notice.body, tag: notice.tag }
    const registration =
      'serviceWorker' in navigator
        ? await navigator.serviceWorker.getRegistration('/')
        : undefined
    if (registration?.active) {
      await registration.showNotification(notice.title, {
        ...options,
        data: { roomId: notice.roomId }
      })
      return
    }
    const notification = new Notification(notice.title, options)
    notification.onclick = () => {
      window.focus()
      this.#emitOpen(notice.roomId)
      notification.close()
    }
  }

  subscribeToOpen(listener: (roomId: string) => void): () => void {
    this.#openListeners.add(listener)
    if (this.#openListeners.size === 1 && 'serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', this.#onMessage)
      // Messages wait in a queue until the page asks for them
      navigator.serviceWorker.startMessages()
    }
    return () => {
      this.#openListeners.delete(listener)
      if (this.#openListeners.size === 0 && 'serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', this.#onMessage)
      }
    }
  }

  readonly #onMessage = (event: MessageEvent): void => {
    const data: unknown = event.data
    if (typeof data !== 'object' || data === null) return
    const { type, roomId } = data as Record<string, unknown>
    if (type === OPEN_ROOM && typeof roomId === 'string') this.#emitOpen(roomId)
  }

  #emitOpen(roomId: string): void {
    this.#openListeners.forEach(listener => {
      listener(roomId)
    })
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
