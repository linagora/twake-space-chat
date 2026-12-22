import { type Notifier } from '@/application/ports/Notifier'
import { RING_MS } from '@/domain/call'
import { expected } from '@/domain/expected'
import { STORAGE_KEYS } from '@/domain/extensions'
import {
  type BrowserPermission,
  type NotificationPreferences
} from '@/domain/notifications'

const PREFERENCES_KEY = STORAGE_KEYS.notifications
const OPEN_ROOM = STORAGE_KEYS.openRoom
const ANSWER_ENTRY = '/answer-call'
const CLOSE_CALL = STORAGE_KEYS.closeCall
const MESSAGE_SOUND = '/message.ogg'
const SOUND_BURST_MS = 1500
const GESTURES = ['pointerdown', 'keydown'] as const
const RING_EVERY_MS = 2000
const RING_LOCK = STORAGE_KEYS.ring
const DEFAULT_PREFERENCES: NotificationPreferences = {
  browser: true,
  sound: true,
  showText: true
}

export class BrowserNotifier implements Notifier {
  readonly #storage: Storage
  readonly #userId: string | null
  #audio: AudioContext | null = null
  #message: HTMLAudioElement | null = null
  #lastSoundAt = 0
  readonly #openListeners = new Set<
    (roomId: string, isAnswer: boolean) => void
  >()
  readonly #shown = new Map<string, Notification>()

  constructor(storage: Storage, userId: string | null = null) {
    this.#storage = storage
    this.#userId = userId
    if (typeof document !== 'undefined') {
      GESTURES.forEach(type => {
        document.addEventListener(type, this.#unlock, { once: true })
      })
    }
  }

  readonly #unlock = (): void => {
    GESTURES.forEach(type => {
      document.removeEventListener(type, this.#unlock)
    })
    const audio = this.#messageAudio()
    audio.muted = true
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
          sound: soundChosen === true ? sound === true : true,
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

  async #show(notice: Parameters<BrowserNotifier['show']>[0]): Promise<void> {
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
      const until = notice.ring?.until ?? Date.now() + RING_MS
      await registration.showNotification(notice.title, {
        ...options,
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
    void this.#claimAnswer().catch(
      expected('no store or a damaged entry only means the page rings')
    )
    if (this.#openListeners.size === 1 && 'serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', this.#onMessage)
      navigator.serviceWorker.startMessages()
    }
    return () => {
      this.#openListeners.delete(listener)
      if (this.#openListeners.size === 0 && 'serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', this.#onMessage)
      }
    }
  }

  async #claimAnswer(): Promise<void> {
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
    if ((await cache.delete(ANSWER_ENTRY)) && isValid) {
      this.#emitOpen(asked.roomId as string, true)
    }
  }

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

  #play(
    notes: readonly { frequency: number; at: number; length: number }[]
  ): void {
    this.#audio ??= new AudioContext()
    const audio = this.#audio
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

  playSound(): void {
    const now = Date.now()
    if (now - this.#lastSoundAt < SOUND_BURST_MS) return
    this.#lastSoundAt = now
    const audio = this.#messageAudio()
    audio.currentTime = 0
    void audio.play().catch(() => undefined)
  }

  startRing(): () => void {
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
