import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp, type ChatApp } from '@/app/createChatApp'
import { type Analytics } from '@/application/ports/Analytics'
import { type AssistantPanel } from '@/application/ports/AssistantPanel'
import { type CallMedia } from '@/application/ports/CallMedia'
import { type Calls } from '@/application/ports/Calls'
import { type DriveShareReader } from '@/application/ports/DriveShareReader'
import { type Directory } from '@/application/ports/Directory'
import { type MailComposer } from '@/application/ports/MailComposer'
import { type MeetingScheduler } from '@/application/ports/MeetingScheduler'
import { type TaskEditor } from '@/application/ports/TaskEditor'
import { type TaskReader } from '@/application/ports/TaskReader'
import { ChatAppProvider } from '@/ui/chatAppContext'

import { type InMemoryChatRepository } from './fakes/InMemoryChatRepository'
import { InMemoryEncryption } from './fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from './fakes/InMemoryRoomManagement'
import { InMemoryScheduledMessages } from './fakes/InMemoryScheduledMessages'
import { chatPorts } from './fakes/chatPorts'
import { renderWithTheme } from './renderWithTheme'

export function renderInChatApp(
  ui: ReactElement,
  repository: InMemoryChatRepository,
  roomManagement = new InMemoryRoomManagement(),
  services: {
    meetUrl?: string | null
    twakeCalendarUrl?: string | null
    twakeTasksUrl?: string | null
    twakeDriveUrl?: string | null
    releaseNotesRoom?: string | null
    twakeMailUrl?: string | null
    publicPagesUrl?: string
  } = {},
  ports: {
    directory?: Directory
    meetingScheduler?: MeetingScheduler
    mailComposer?: MailComposer
    assistantPanel?: AssistantPanel
    taskReader?: TaskReader
    taskEditor?: TaskEditor
    driveShareReader?: DriveShareReader
    analytics?: Analytics
    calls?: Calls
    callMedia?: CallMedia
  } = {}
): ChatApp {
  const app = createChatApp({
    ...chatPorts(repository),
    scheduledMessages: new InMemoryScheduledMessages(),
    roomManagement,
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    meetUrl: services.meetUrl ?? null,
    ...ports
  })
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <ChatAppProvider
        value={{
          app,
          accountKey: '@a:localhost',
          userId: '@a:localhost',
          twakeCalendarUrl: services.twakeCalendarUrl ?? null,
          twakeTasksUrl: services.twakeTasksUrl ?? null,
          twakeDriveUrl: services.twakeDriveUrl ?? null,
          releaseNotesRoom: services.releaseNotesRoom ?? null,
          twakeMailUrl: services.twakeMailUrl ?? null,
          ...(services.publicPagesUrl && {
            publicPagesUrl: services.publicPagesUrl
          })
        }}
      >
        {ui}
      </ChatAppProvider>
    </QueryClientProvider>
  )
  return app
}

export function stubMediaBrowser(): {
  play: jest.SpyInstance
  downloads: jest.SpyInstance
} {
  URL.createObjectURL = (blob: Blob) => `blob:${blob.type}`
  URL.revokeObjectURL = () => undefined
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined
  })) as never
  class NoObserver {
    observe(): void {
      // jsdom lays nothing out
    }
    unobserve(): void {
      // nothing observed
    }
    disconnect(): void {
      // nothing observed
    }
    takeRecords(): [] {
      return []
    }
  }
  globalThis.ResizeObserver = NoObserver
  globalThis.IntersectionObserver = NoObserver as never
  return {
    play: jest
      .spyOn(HTMLMediaElement.prototype, 'play')
      .mockResolvedValue(undefined),
    downloads: jest
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined)
  }
}
