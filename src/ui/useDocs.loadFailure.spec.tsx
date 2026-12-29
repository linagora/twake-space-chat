/** @jest-environment jsdom */
// The dialog of Twake Docs whose code does not load: the notice closes it,
// and the creation it held ends as unavailable.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { TwakeMuiThemeProvider } from '@linagora/twake-mui'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { ACCESSIBLE_THEME } from '@/app/theme'
import { type DocsIntents } from '@/application/ports/DocsIntents'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { stubTabs } from '@/test/stubTabs'

import { ChatAppProvider } from './chatAppContext'
import { roomListQuery } from './queries'
import { type Docs, useDocs } from './useDocs'

jest.mock('./DocsDialog', () => {
  throw new Error('Loading chunk failed')
})

const ME = '@me:twake.test'
const DOCS = 'https://docs.twake.test'
const ROOM = '!room:twake.test'

const docs: DocsIntents = {
  isSignedIn: () => true,
  signIn: () => Promise.resolve(),
  create: () => new Promise(() => undefined),
  open: () => new Promise(() => undefined),
  stop: () => undefined
}

beforeEach(() => {
  globalThis.reportError = jest.fn()
})

afterEach(() => {
  jest.restoreAllMocks()
  Reflect.deleteProperty(globalThis, 'reportError')
})

async function renderDocs(
  analytics: InMemoryAnalytics
): Promise<{ current: Docs }> {
  const app = createChatApp({
    ...chatPorts(
      new InMemoryChatRepository({
        rooms: [aRoom({ id: ROOM, isEncrypted: false })]
      })
    ),
    roomManagement: new InMemoryRoomManagement(ME),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics,
    docs
  })
  const current = {} as { current: Docs }
  function Host(): ReactElement | null {
    current.current = useDocs(ROOM)
    return current.current.dialog
  }
  // The room list, read before: the room is known to be in the clear
  const client = new QueryClient()
  await client.query(roomListQuery(app, ME))
  render(
    <TwakeMuiThemeProvider themeOptions={ACCESSIBLE_THEME}>
      <I18nProvider lang="en">
        <QueryClientProvider client={client}>
          <ChatAppProvider
            value={{ app, accountKey: ME, userId: ME, twakeDocsUrl: DOCS }}
          >
            <Host />
          </ChatAppProvider>
        </QueryClientProvider>
      </I18nProvider>
    </TwakeMuiThemeProvider>
  )
  return current
}

test('a creation whose dialog does not load ends as unavailable once its notice closes', async () => {
  const analytics = new InMemoryAnalytics()
  const host = await renderDocs(analytics)
  const create = host.current.actionFor(aMessage({ text: 'Plan' }))

  act(() => {
    create?.(new MouseEvent('click', { detail: 1 }), '')
  })
  fireEvent.click(await screen.findByRole('button', { name: 'Close' }))

  expect(screen.queryByRole('dialog')).toBeNull()
  expect(
    analytics.events.filter(event => event.name === 'doc_form_closed')
  ).toEqual([{ name: 'doc_form_closed', outcome: 'unavailable' }])
})

test('a link whose dialog does not load opens in a tab once its notice closes', async () => {
  const tabs = stubTabs()
  const analytics = new InMemoryAnalytics()
  const host = await renderDocs(analytics)
  const link = `${DOCS}/docs/0b9f2c1e-7a3d-4c55-9e01-5d2f6a8b1c34/`

  act(() => {
    host.current.openLink(link)
  })
  fireEvent.click(await screen.findByRole('button', { name: 'Close' }))
  await act(async () => {
    await Promise.resolve()
  })

  expect(screen.queryByRole('dialog')).toBeNull()
  expect(tabs.opened()).toEqual([link])
  expect(
    analytics.events.filter(event => event.name === 'doc_form_closed')
  ).toEqual([])
})
