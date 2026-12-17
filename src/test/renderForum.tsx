import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp, type ChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { type Forum } from '@/application/ports/Forum'
import { ChatAppProvider } from '@/ui/chatAppContext'

import { aMessage } from './builders'
import { InMemoryChatRepository } from './fakes/InMemoryChatRepository'
import { InMemoryEncryption } from './fakes/InMemoryEncryption'
import { InMemoryForum } from './fakes/InMemoryForum'
import { InMemoryRoomManagement } from './fakes/InMemoryRoomManagement'
import { chatPorts } from './fakes/chatPorts'
import { renderWithTheme } from './renderWithTheme'

export const FORUM_ROOM = '!forum:test'
export const ME = '@me:test'

export interface RenderedForum {
  app: ChatApp
  forum: Forum
  repository: InMemoryChatRepository
  analytics: InMemoryAnalytics
}

/** What jsdom lacks and the screens ask the window for. */
export function stubForumBrowser(): void {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined
  })) as never
  globalThis.ResizeObserver = class {
    observe = (): void => undefined
    unobserve = (): void => undefined
    disconnect = (): void => undefined
  }
  Element.prototype.scrollIntoView = () => undefined
}

/**
 * Renders a screen of the forum in the app of the in-memory fakes. The forum
 * room is `FORUM_ROOM`; `rootsOf` are the ids of posts whose root event the
 * room also holds, as a thread root, so that their replies can be read and
 * written.
 */
export function renderForum(
  ui: ReactElement,
  options: {
    forum?: Forum
    lang?: 'en' | 'fr'
    /** The members and permissions of the forum room, for « @ ». */
    roomManagement?: InMemoryRoomManagement
    /** The root events of the room: a post is the root of a thread. */
    roots?: readonly { id: string; text: string }[]
    /** Thread replies, by the id of the post. */
    replies?: Readonly<Record<string, readonly { id: string; text: string }[]>>
  } = {}
): RenderedForum {
  stubForumBrowser()
  const forum = options.forum ?? new InMemoryForum(ME, [FORUM_ROOM])
  const roots = (options.roots ?? []).map(root =>
    aMessage({ id: root.id, text: root.text, senderName: 'Me', isOwn: true })
  )
  const repository = new InMemoryChatRepository({
    rooms: [],
    messages: { [FORUM_ROOM]: roots }
  })
  for (const root of roots) {
    repository.seedThread(root.id, [
      root,
      ...(options.replies?.[root.id] ?? []).map(reply =>
        aMessage({
          id: reply.id,
          text: reply.text,
          senderId: '@peer:test',
          senderName: 'Peer'
        })
      )
    ])
  }
  const analytics = new InMemoryAnalytics()
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: options.roomManagement ?? new InMemoryRoomManagement(ME),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics,
    forum
  })
  renderWithTheme(
    <I18nProvider lang={options.lang ?? 'en'}>
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ChatAppProvider value={{ app, accountKey: ME, userId: ME }}>
          {ui}
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
  return { app, forum, repository, analytics }
}
