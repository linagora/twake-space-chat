import { type Notifier } from '@/application/ports/Notifier'
import { RING_MS } from '@/domain/call'
import { STORAGE_KEYS } from '@/domain/extensions'
import {
  type BrowserPermission,
  type NotificationPreferences
} from '@/domain/notifications'

const PREFERENCES_KEY = STORAGE_KEYS.notifications
/** What `public/push-sw.js` sends a tab on a click: open this room. */
const OPEN_ROOM = STORAGE_KEYS.openRoom
/**
 * Left by `public/push-sw.js` for the page it opens: only a click on the button
 * of a ring writes it, unlike an address, which anyone can send.
 */
const ANSWER_ENTRY = '/answer-call'
/** Read by `public/push-sw.js`: closes a call a closed tab leaves on screen. */
const CLOSE_CALL = STORAGE_KEYS.closeCall
const MESSAGE_SOUND = '/message.ogg'
const SOUND_BURST_MS = 1500
const GESTURES = ['pointerdown', 'keydown'] as const
const RING_EVERY_MS = 2000
/** The lock the tabs and frames of the app share: the one holding it rings. */
const RING_LOCK = STORAGE_KEYS.ring
// On by default, as the Flutter client: the permission is asked at the first
// action of the user (NotificationsWatcher, D71), and the sound is on (D240)
const DEFAULT_PREFERENCES: NotificationPreferences = {
  browser: true,
  sound: true,
  showText: true
}

/**
 * System notifications through the push worker or the Notification API, a
 * short sound through Web Audio (no file to host), preferences in the storage
 * of this device.
 */
export class BrowserNotifier implements Notifier {
  readonly #storage: Storage
  /** The account whose notifications this one shows and opens (D373). */
  readonly #userId: string | null
  #audio: AudioContext | null = null
  #message: HTMLAudioElement | null = null
  #lastSoundAt = 0
  readonly #openListeners = new Set<
    (roomId: string, isAnswer: boolean) => void
  >()
  /** Shown by `new Notification`, without the push worker: closed by tag. */
  readonly #shown = new Map<string, Notification>()

  constructor(storage: Storage, userId: string | null = null) {
    this.#storage = storage
    this.#userId = userId
    // Background playback needs a first gesture of the user on the page (D240)
    if (typeof document !== 'undefined') {
      GESTURES.forEach(type => {
        document.addEventListener(type, this.#unlock, { once: true })
      })
    }
  }

  /** The first click or key unlocks the audio element for later, hidden tab too. */
  readonly #unlock = (): void => {
    GESTURES.forEach(type => {
      document.removeEventListener(type, this.#unlock)
    })
    const audio = this.#messageAudio()
    audio.muted = true
    // Old browsers return nothing from play()
    void Promise.resolve(audio.play())
      .then(() => {
        audio.pause()
        audio.currentTime = 0
        audio.muted = false
        return undefined
      })
      .catch(() => {
        audio.muted = false
      })
  }

  #messageAudio(): HTMLAudioElement {
    this.#message ??= new Audio(MESSAGE_SOUND)
    return this.#message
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
        const { soundChosen } = stored as Record<string, unknown>
        return {
          browser: browser === true,
          // Off only when the user turned it off: older saves hold the old
          // default (off) without a choice, and get the sound (D240)
          sound: soundChosen === true ? sound === true : true,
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
    this.#storage.setItem(
      PREFERENCES_KEY,
      JSON.stringify({ ...preferences, soundChosen: true })
    )
  }

  show(notice: {
    title: string
    body: string
    tag: string
    roomId: string
    silent?: boolean
    answerLabel?: string
    declineLabel?: string
    ring?: { eventId: string; until: number }
  }): void {
    if (this.fetchPermission() !== 'granted') return
    void this.#show(notice).catch(() => undefined)
  }

  /**
   * Through the push worker when there is one: Chrome on Android refuses
   * `new Notification`, and the worker then sees what a tab already showed
   * (one tag per message, D70). Its clicks come back as a message.
   */
  async #show(notice: Parameters<BrowserNotifier['show']>[0]): Promise<void> {
    // Silent only for a message sent without sound (#1185); otherwise the
    // system plays its sound, the only one with no tab (D240)
    const options = {
      body: notice.body,
      tag: notice.tag,
      silent: notice.silent === true
    }
    const registration =
      'serviceWorker' in navigator
        ? await navigator.serviceWorker.getRegistration('/')
        : undefined
    if (registration?.active) {
      // A ring known only from the call itself lasts as long as one of ours
      const until = notice.ring?.until ?? Date.now() + RING_MS
      await registration.showNotification(notice.title, {
        ...options,
        // Only a worker's notification takes buttons (`new Notification`
        // refuses them)
        ...(notice.answerLabel === undefined
          ? {}
          : {
              requireInteraction: true,
              actions: [
                { action: 'answer', title: notice.answerLabel },
                ...(notice.ring && notice.declineLabel !== undefined
                  ? [{ action: 'decline', title: notice.declineLabel }]
                  : [])
              ]
            }),
        data: {
          roomId: notice.roomId,
          userId: this.#userId,
          ...(notice.answerLabel === undefined
            ? {}
            : { until, eventId: notice.ring?.eventId })
        }
      })
      if (notice.answerLabel !== undefined) {
        registration.active.postMessage({
          type: CLOSE_CALL,
          tag: notice.tag,
          until
        })
      }
      return
    }
    const notification = new Notification(notice.title, options)
    this.#shown.set(notice.tag, notification)
    notification.onclose = () => {
      if (this.#shown.get(notice.tag) === notification) {
        this.#shown.delete(notice.tag)
      }
    }
    notification.onclick = () => {
      window.focus()
      this.#emitOpen(notice.roomId, false)
      notification.close()
    }
  }

  subscribeToOpen(
    listener: (roomId: string, isAnswer: boolean) => void
  ): () => void {
    this.#openListeners.add(listener)
    // eslint-disable-next-line no-restricted-syntax -- expected: no store or a damaged entry only means the page rings
    void this.#claimAnswer().catch(() => undefined)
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

  /** The button of a ring, with every tab closed: this page is what it opened. */
  async #claimAnswer(): Promise<void> {
    // A frame may not be on screen: never its microphone (D578)
    if (window.self !== window.top || !('caches' in globalThis)) return
    const cache = await globalThis.caches.open(STORAGE_KEYS.answerCall)
    const entry = await cache.match(ANSWER_ENTRY)
    if (!entry) return
    const asked = (await entry.json()) as Record<string, unknown>
    if (!this.#isMine(asked.userId)) return
    const isValid =
      typeof asked.roomId === 'string' &&
      typeof asked.until === 'number' &&
      Date.now() < asked.until
    // Delete says who took it: a page has several subscribers over time
    if ((await cache.delete(ANSWER_ENTRY)) && isValid) {
      this.#emitOpen(asked.roomId as string, true)
    }
  }

  /**
   * A notification of another account opens that one. ponytail: a push worker
   * of before multi-account names none, and every account opens it, until the
   * new worker takes over (skipWaiting)
   */
  #isMine(userId: unknown): boolean {
    return (
      typeof userId !== 'string' ||
      this.#userId === null ||
      userId === this.#userId
    )
  }

  readonly #onMessage = (event: MessageEvent): void => {
    const data: unknown = event.data
    if (typeof data !== 'object' || data === null) return
    const { type, roomId, userId, isAnswer } = data as Record<string, unknown>
    if (
      type === OPEN_ROOM &&
      typeof roomId === 'string' &&
      this.#isMine(userId)
    ) {
      this.#emitOpen(roomId, isAnswer === true)
    }
  }

  #emitOpen(roomId: string, isAnswer: boolean): void {
    // The test notification of the Settings names no room: nothing to open
    if (roomId === '') return
    this.#openListeners.forEach(listener => {
      listener(roomId, isAnswer)
    })
  }

  close(tag: string): void {
    this.#shown.get(tag)?.close()
    void this.#closeShownByWorker(tag).catch(() => undefined)
  }

  async #closeShownByWorker(tag: string): Promise<void> {
    if (!('serviceWorker' in navigator)) return
    const registration = await navigator.serviceWorker.getRegistration('/')
    const notifications = (await registration?.getNotifications({ tag })) ?? []
    notifications.forEach(notification => {
      notification.close()
    })
  }

  /** Short notes, quiet: the context is created on first use. */
  #play(
    notes: readonly { frequency: number; at: number; length: number }[]
  ): void {
    this.#audio ??= new AudioContext()
    const audio = this.#audio
    // Without a gesture of the user on the page yet, the browser keeps the
    // context suspended: asked again, and these notes skipped, as they would
    // all play at once when it resumes. A ring starts at the first click
    if (audio.state !== 'running') {
      void audio.resume().catch(() => undefined)
      return
    }
    const start = audio.currentTime
    notes.forEach(({ frequency, at, length }) => {
      const oscillator = audio.createOscillator()
      const gain = audio.createGain()
      oscillator.frequency.value = frequency
      gain.gain.setValueAtTime(0.08, start + at)
      gain.gain.exponentialRampToValueAtTime(0.001, start + at + length)
      oscillator.connect(gain).connect(audio.destination)
      oscillator.start(start + at)
      oscillator.stop(start + at + length)
    })
  }

  /**
   * The sound of the Flutter client (`public/message.ogg`). Browsers ignore
   * the `sound` of a notification: it plays only while a tab is alive. One
   * sound for a burst of messages.
   */
  playSound(): void {
    const now = Date.now()
    if (now - this.#lastSoundAt < SOUND_BURST_MS) return
    this.#lastSoundAt = now
    // Whatever the visibility of the tab: nothing here looks at it (D240)
    const audio = this.#messageAudio()
    audio.currentTime = 0
    // Refused without a gesture of the user on the page yet: no sound
    void audio.play().catch(() => undefined)
  }

  startRing(): () => void {
    // Two rising triplets every two seconds, as a phone rings
    const ring = (): void => {
      this.#play(
        [0, 0.15, 0.3, 0.6, 0.75, 0.9].map((at, index) => ({
          frequency: [660, 880, 990][index % 3] ?? 880,
          at,
          length: 0.13
        }))
      )
    }
    let timer: ReturnType<typeof setInterval> | undefined
    const start = (): void => {
      ring()
      timer = setInterval(ring, RING_EVERY_MS)
    }
    const stopped = new AbortController()
    // One tab or frame of the app rings at a time (D108); the others wait
    // for the lock, and ring if the first stops while they still ring
    if ('locks' in navigator) {
      navigator.locks
        .request(RING_LOCK, { signal: stopped.signal }, () => {
          start()
          return new Promise<void>(resolve => {
            stopped.signal.addEventListener('abort', () => {
              resolve()
            })
          })
        })
        // Stopped while waiting for the lock
        .catch(() => undefined)
    } else {
      start()
    }
    return () => {
      clearInterval(timer)
      stopped.abort()
    }
  }
}
