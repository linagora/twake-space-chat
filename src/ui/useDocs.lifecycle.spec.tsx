/** @jest-environment jsdom */
// A creation of Twake Docs that the room left (another room chosen while the
// sign-in or the form was on), and a second click while signing in: each
// creation opened is closed once.
import { act, render, screen } from '@testing-library/react'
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
import { aMessage } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'

import { ChatAppProvider } from './chatAppContext'
import { type Docs, useDocs } from './useDocs'

const ME = '@me:twake.test'
const DOCS = 'https://docs.twake.test'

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

function renderDocs(docs: DocsIntents): {
  host: { current: Docs }
  analytics: InMemoryAnalytics
  unmount: () => void
} {
  const analytics = new InMemoryAnalytics()
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({ rooms: [] })),
    roomManagement: new InMemoryRoomManagement(ME),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics,
    docs
  })
  const host = {} as { current: Docs }
  function Host(): ReactElement | null {
    host.current = useDocs('!room:twake.test')
    return host.current.dialog
  }
  const { unmount } = render(
    <TwakeMuiThemeProvider themeOptions={ACCESSIBLE_THEME}>
      <I18nProvider lang="en">
        <ChatAppProvider
          value={{ app, accountKey: ME, userId: ME, twakeDocsUrl: DOCS }}
        >
          <Host />
        </ChatAppProvider>
      </I18nProvider>
    </TwakeMuiThemeProvider>
  )
  return { host, analytics, unmount }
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
  const { host, analytics, unmount } = renderDocs(docs)

  create(host, 'Plan')
  unmount()
  await docs.signsIn()

  expect(tracked(analytics)).toEqual([opened, cancelled])
  expect(docs.drafts).toEqual([])
})

test('a room left with the form of Docs on closes its creation, cancelled', async () => {
  const docs = new PendingDocs(true)
  const { host, analytics, unmount } = renderDocs(docs)

  create(host, 'Plan')
  await screen.findByRole('dialog')
  unmount()

  expect(tracked(analytics)).toEqual([opened, cancelled])
  expect(docs.stopCount).toBe(1)
})

test('a second click while signing in keeps the first creation alone', async () => {
  const docs = new PendingDocs(false)
  const { host, analytics } = renderDocs(docs)

  create(host, 'First')
  create(host, 'Second')
  await docs.signsIn()
  await screen.findByRole('dialog')

  expect(tracked(analytics)).toEqual([opened])
  expect(docs.drafts.map(draft => draft.title)).toEqual(['First'])
})
