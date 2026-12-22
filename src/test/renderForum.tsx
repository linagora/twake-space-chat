import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp, type ChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { type Forum } from '@/application/ports/Forum'
import { type Attachment } from '@/domain/attachment'
import { type ComposerStyle } from '@/domain/composerStyle'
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

export function renderForum(
  ui: ReactElement,
  options: {
    forum?: Forum
    lang?: 'en' | 'fr'
    composerStyle?: ComposerStyle
    roomManagement?: InMemoryRoomManagement
    roots?: readonly { id: string; text: string }[]
    replies?: Readonly<
      Record<
        string,
        readonly {
          id: string
          text: string
          senderAvatarUrl?: string
          attachment?: Attachment
        }[]
      >
    >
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
          senderName: 'Peer',
          senderAvatarUrl: reply.senderAvatarUrl ?? null,
          attachment: reply.attachment ?? null
        })
      )
    ])
  }
  if (options.composerStyle) repository.composerStyle = options.composerStyle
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
