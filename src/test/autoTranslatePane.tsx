import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, waitFor } from '@testing-library/react'
import { type ReactElement } from 'react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { type Scribe } from '@/application/ports/Scribe'
import { type Message, type RoomInfo } from '@/domain/message'
import { type Room } from '@/domain/room'
import { type ScribePrompt } from '@/domain/scribe'
import { ChatPane } from '@/ui/ChatPane'
import { ChatAppProvider } from '@/ui/chatAppContext'

import { InMemoryChatRepository } from './fakes/InMemoryChatRepository'
import { InMemoryEncryption } from './fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from './fakes/InMemoryRoomManagement'
import { chatPorts } from './fakes/chatPorts'
import { stubMediaBrowser } from './renderInChatApp'
import { renderWithTheme, themed } from './renderWithTheme'

export const ME = '@me:test'
export const PEER = '@peer:test'

export interface FakeScribe extends Scribe {
  asked: { roomId: string; prompt: ScribePrompt; text: string }[]
  signIns: number
  release: () => void
  held: () => number
}

export const englishOf = (text: string): string => `In English: ${text}`

export const aScribe = (
  options: { isSignedIn?: boolean; isHeld?: boolean; fails?: boolean } = {}
): FakeScribe => {
  const waiting: (() => void)[] = []
  const scribe: FakeScribe = {
    asked: [],
    signIns: 0,
    host: () => 'stack.example',
    isSignedIn: () => options.isSignedIn ?? true,
    signIn: () => {
      scribe.signIns += 1
      return Promise.resolve()
    },
    rewrite: (roomId, prompt, text) => {
      scribe.asked.push({ roomId, prompt, text })
      if (options.fails) return Promise.reject(new Error('503'))
      if (!options.isHeld) return Promise.resolve(englishOf(text))
      return new Promise(resolve => {
        waiting.push(() => {
          resolve(englishOf(text))
        })
      })
    },
    release: () => {
      act(() => {
        waiting.shift()?.()
      })
    },
    held: () => waiting.length
  }
  return scribe
}

const onScreen = new Set<string>()
const observers = new Set<FakeIntersectionObserver>()

const belongsTo = (target: Element, eventId: string): boolean => {
  const anchor = document.getElementById(`message-${eventId}`)
  if (!anchor) return false
  if (anchor.contains(target)) return true
  return (
    target.contains(anchor) &&
    target.querySelectorAll('[data-testid="message"]').length <= 1
  )
}

const entryOf = (target: Element, isOn: boolean): IntersectionObserverEntry => {
  const box = {
    top: 0,
    bottom: 100,
    left: 0,
    right: 300,
    height: 100,
    width: 300,
    x: 0,
    y: 0
  }
  const none = { ...box, bottom: 0, right: 0, height: 0, width: 0 }
  return {
    target,
    isIntersecting: isOn,
    intersectionRatio: isOn ? 1 : 0,
    boundingClientRect: box as DOMRectReadOnly,
    intersectionRect: (isOn ? box : none) as DOMRectReadOnly,
    rootBounds: { ...box, bottom: 800, height: 800 } as DOMRectReadOnly,
    time: Date.now()
  }
}

class FakeIntersectionObserver implements IntersectionObserver {
  readonly root = null
  readonly rootMargin: string
  readonly scrollMargin = '0px'
  readonly thresholds: readonly number[]
  readonly targets = new Set<Element>()
  readonly #callback: IntersectionObserverCallback

  constructor(
    callback: IntersectionObserverCallback,
    options: IntersectionObserverInit = {}
  ) {
    this.#callback = callback
    this.rootMargin = options.rootMargin ?? '0px'
    const threshold = options.threshold ?? 0
    this.thresholds = Array.isArray(threshold) ? threshold : [threshold]
    observers.add(this)
  }

  observe(target: Element): void {
    this.targets.add(target)
    const isOn = [...onScreen].some(id => belongsTo(target, id))
    if (!isOn) return
    setTimeout(() => {
      if (this.targets.has(target)) this.fire([entryOf(target, true)])
    }, 0)
  }

  unobserve(target: Element): void {
    this.targets.delete(target)
  }

  disconnect(): void {
    this.targets.clear()
    observers.delete(this)
  }

  takeRecords(): IntersectionObserverEntry[] {
    return []
  }

  fire(entries: IntersectionObserverEntry[]): void {
    this.#callback(entries, this)
  }
}

const move = (eventId: string, isOn: boolean): void => {
  if (isOn) onScreen.add(eventId)
  else onScreen.delete(eventId)
  act(() => {
    for (const observer of [...observers]) {
      const entries = [...observer.targets]
        .filter(target => belongsTo(target, eventId))
        .map(target => entryOf(target, isOn))
      if (entries.length > 0) observer.fire(entries)
    }
  })
}

export const show = (eventId: string): void => {
  move(eventId, true)
}

export const hide = (eventId: string): void => {
  move(eventId, false)
}

let isFocused = true

export const userIsThere = (): void => {
  isFocused = true
  act(() => {
    window.dispatchEvent(new Event('focus'))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' }))
  })
}

export const userIsAway = (): void => {
  isFocused = false
  act(() => {
    window.dispatchEvent(new Event('blur'))
  })
}

export function setUpPage(): void {
  stubMediaBrowser()
  onScreen.clear()
  observers.clear()
  globalThis.IntersectionObserver = FakeIntersectionObserver
  isFocused = true
  jest.spyOn(document, 'hasFocus').mockImplementation(() => isFocused)
  jest.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  jest.useFakeTimers({
    now: Date.now() + 3_600_000,
    doNotFake: [
      'hrtime',
      'nextTick',
      'performance',
      'queueMicrotask',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'requestIdleCallback',
      'cancelIdleCallback',
      'setImmediate',
      'clearImmediate',
      'setInterval',
      'clearInterval',
      'setTimeout',
      'clearTimeout'
    ]
  })
}

export function tearDownPage(): void {
  jest.useRealTimers()
}

export const later = (ms: number): void => {
  jest.setSystemTime(Date.now() + ms)
}

let counter = 0
export const anEventId = (): string => {
  counter += 1
  return `$auto-${String(counter)}`
}

export const anInfo = (room: Room): RoomInfo => ({
  roomId: room.id,
  name: room.name,
  avatarUrl: null,
  memberCount: 3,
  description: null,
  shareAlias: null,
  notificationLevel: 'all'
})

export interface AutoTranslatePane {
  scribe: FakeScribe | null
  repository: InMemoryChatRepository
  analytics: InMemoryAnalytics
  receive: (roomId: string, messages: readonly Message[]) => Promise<void>
  open: (roomId: string) => void
  settled: () => Promise<void>
}

export function renderAutoTranslatePane(seed: {
  rooms: readonly { room: Room; messages: readonly Message[] }[]
  autoTranslate: ScribePrompt | null
  scribe?: FakeScribe | null
}): AutoTranslatePane {
  const served = new Map(
    seed.rooms.map(({ room, messages }) => [room.id, [...messages]])
  )
  const repository = new InMemoryChatRepository({
    rooms: seed.rooms.map(({ room }) => room),
    infos: seed.rooms.map(({ room }) => anInfo(room)),
    messages: Object.fromEntries(served)
  })
  repository.syncState = 'ready'
  repository.autoTranslate = seed.autoTranslate
  const scribe = seed.scribe === undefined ? aScribe() : seed.scribe
  const analytics = new InMemoryAnalytics()
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(ME),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics,
    ...(scribe ? { scribe } : {})
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  })
  const tree = (roomId: string): ReactElement => (
    <I18nProvider lang="en">
      <QueryClientProvider client={client}>
        <ChatAppProvider value={{ app, accountKey: ME, userId: ME }}>
          <ChatPane
            roomId={roomId}
            isInfoOpen={false}
            onToggleInfo={() => undefined}
            onSearch={() => undefined}
            onOpenThread={() => undefined}
            onOpenProfile={() => undefined}
            focusEventId={null}
            isListFolded={false}
            onToggleList={() => undefined}
            isEmbedded={false}
          />
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
  const first = seed.rooms[0]
  if (!first) throw new Error('a pane needs a room')
  const { rerender } = renderWithTheme(tree(first.room.id))
  return {
    scribe,
    repository,
    analytics,
    receive: async (roomId, messages) => {
      const list = served.get(roomId)
      if (!list) throw new Error(`no room ${roomId}`)
      list.splice(0, list.length, ...messages)
      await act(() => client.invalidateQueries())
    },
    open: roomId => {
      rerender(themed(tree(roomId)))
    },
    settled: async () => {
      await waitFor(() => {
        expect(client.isFetching()).toBe(0)
      })
      await act(
        () =>
          new Promise<void>(resolve => {
            setTimeout(resolve, 50)
          })
      )
    }
  }
}
