/** @jest-environment jsdom */
// A creation of Twake Docs that the room left (another room chosen while the
// sign-in or the form was on), and a second click while signing in: each
// creation opened is closed once.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import { type ReactElement } from 'react'

import { TwakeMuiThemeProvider } from '@linagora/twake-mui'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { ACCESSIBLE_THEME } from '@/app/theme'
import {
  type DocsDraft,
  type DocsIntents
} from '@/application/ports/DocsIntents'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'

import { ChatAppProvider } from './chatAppContext'
import { roomListQuery } from './queries'
import { type Docs, useDocs } from './useDocs'

const ME = '@me:twake.test'
const DOCS = 'https://docs.twake.test'
const ROOM = '!room:twake.test'
const SECRET = '!secret:twake.test'

class PendingDocs implements DocsIntents {
  readonly drafts: DocsDraft[] = []
  #isSignedIn: boolean
  #signedIn: () => void = () => undefined

  constructor(isSignedIn: boolean) {
    this.#isSignedIn = isSignedIn
  }

  isSignedIn(): boolean {
    return this.#isSignedIn
  }

  signIn(): Promise<void> {
    return new Promise(resolve => {
      this.#signedIn = () => {
        this.#isSignedIn = true
        resolve()
      }
    })
  }

  /** The sign-in answers. */
  signsIn(): Promise<void> {
    return act(async () => {
      this.#signedIn()
      await Promise.resolve()
    })
  }

  create(_: HTMLElement, draft: DocsDraft): Promise<null> {
    this.drafts.push(draft)
    return new Promise(() => undefined)
  }

  open(): Promise<void> {
    return new Promise(() => undefined)
  }

  stopCount = 0

  stop(): void {
    this.stopCount += 1
  }
}

async function renderDocs(docs: DocsIntents): Promise<{
  host: { current: Docs }
  analytics: InMemoryAnalytics
  unmount: () => void
  /** Shows the room `roomId` in the same pane, as choosing another room does. */
  moveTo: (roomId: string) => void
}> {
  const analytics = new InMemoryAnalytics()
  const app = createChatApp({
    ...chatPorts(
      new InMemoryChatRepository({
        rooms: [
          aRoom({ id: ROOM, isEncrypted: false }),
          aRoom({ id: SECRET, isEncrypted: true })
        ]
      })
    ),
    roomManagement: new InMemoryRoomManagement(ME),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics,
    docs
  })
  const host = {} as { current: Docs }
  function Host({ roomId }: { roomId: string }): ReactElement | null {
    host.current = useDocs(roomId)
    return host.current.dialog
  }
  // The room list, read before: whether each room is encrypted is known
  const client = new QueryClient()
  await client.query(roomListQuery(app, ME))
  const view = (roomId: string): ReactElement => (
    <TwakeMuiThemeProvider themeOptions={ACCESSIBLE_THEME}>
      <I18nProvider lang="en">
        <QueryClientProvider client={client}>
          <ChatAppProvider
            value={{ app, accountKey: ME, userId: ME, twakeDocsUrl: DOCS }}
          >
            <Host roomId={roomId} />
          </ChatAppProvider>
        </QueryClientProvider>
      </I18nProvider>
    </TwakeMuiThemeProvider>
  )
  const { unmount, rerender } = render(view(ROOM))
  return {
    host,
    analytics,
    unmount,
    moveTo: roomId => {
      rerender(view(roomId))
    }
  }
}

const tracked = (analytics: InMemoryAnalytics): unknown[] =>
  analytics.events.filter(event => event.name.startsWith('doc_form_'))
const opened = { name: 'doc_form_opened', input: 'pointer' }
const cancelled = { name: 'doc_form_closed', outcome: 'cancelled' }

function create(host: { current: Docs }, text: string): void {
  act(() => {
    host.current.actionFor(aMessage({ text }))?.(
      new MouseEvent('click', { detail: 1 }),
      ''
    )
  })
}

test('a room left while signing in closes its creation, cancelled', async () => {
  const docs = new PendingDocs(false)
  const { host, analytics, unmount } = await renderDocs(docs)

  create(host, 'Plan')
  unmount()
  await docs.signsIn()

  expect(tracked(analytics)).toEqual([opened, cancelled])
  expect(docs.drafts).toEqual([])
})

test('a room left with the form of Docs on closes its creation, cancelled', async () => {
  const docs = new PendingDocs(true)
  const { host, analytics, unmount } = await renderDocs(docs)

  create(host, 'Plan')
  await screen.findByRole('dialog')
  unmount()

  expect(tracked(analytics)).toEqual([opened, cancelled])
  expect(docs.stopCount).toBe(1)
})

test('a second click while signing in keeps the first creation alone', async () => {
  const docs = new PendingDocs(false)
  const { host, analytics } = await renderDocs(docs)

  create(host, 'First')
  create(host, 'Second')
  await docs.signsIn()
  await screen.findByRole('dialog')

  expect(tracked(analytics)).toEqual([opened])
  expect(docs.drafts.map(draft => draft.title)).toEqual(['First'])
})

test('another room chosen while the warning of an encrypted room is on closes it, cancelled', async () => {
  const docs = new PendingDocs(true)
  const { host, analytics, moveTo } = await renderDocs(docs)
  moveTo(SECRET)

  create(host, 'Plan')
  await screen.findByRole('dialog', { name: 'This conversation is encrypted' })
  moveTo(ROOM)

  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull()
  })
  expect(tracked(analytics)).toEqual([opened, cancelled])
  expect(docs.drafts).toEqual([])
})
