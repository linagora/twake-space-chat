/** @jest-environment jsdom */
// Clément, 2026-11-23: a click on a reaction pill or a quick reaction shows
// the new state at once, before the server answers; if the server refuses,
// the reaction goes back to what it was.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { type Reaction, type RoomInfo } from '@/domain/message'
import { type Result } from '@/domain/result'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { stubMediaBrowser } from '@/test/renderInChatApp'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { ChatPane } from './ChatPane'
import { ChatAppProvider } from './chatAppContext'

jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/', search: '', state: null, key: 'k' }),
  useNavigate: () => () => undefined,
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useMatch: () => null,
  useParams: () => ({}),
  useNavigationType: () => 'POP',
  NavigationType: { Replace: 'REPLACE', Pop: 'POP', Push: 'PUSH' }
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: object) =>
      params ? `${key} ${JSON.stringify(params)}` : key,
    lang: 'en'
  })
}))

// The user, as the in-memory repository names its own reactions
const ME = '@me:test'
const BOB = '@bob:test'
const ROOM = '!room:test'

const INFO: RoomInfo = {
  roomId: ROOM,
  name: 'Team',
  avatarUrl: null,
  memberCount: 2,
  description: null,
  shareAlias: null,
  notificationLevel: 'all'
}

const given = (
  key: string,
  ownReactionId: string | null,
  senders: string[]
): Reaction => ({
  key,
  count: senders.length,
  ownReactionId,
  senders: senders.map(userId => ({ userId, name: userId, avatarUrl: null }))
})

/** A desktop: MUI reads the breakpoints through matchMedia. */
function atDesktop(): void {
  window.matchMedia = jest.fn().mockImplementation((query: string) => {
    const min = /min-width:\s*([\d.]+)px/.exec(query)
    const max = /max-width:\s*([\d.]+)px/.exec(query)
    return {
      matches:
        (!min || 1280 >= Number(min[1])) && (!max || 1280 <= Number(max[1])),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined
    }
  })
}

const settle = (): Promise<void> =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0))
  })

/**
 * Holds every reaction and redaction the app sends until the test answers
 * it: `true` lets the write through to the repository, `false` refuses it.
 */
function holdWrites(repository: InMemoryChatRepository): {
  answer: (ok: boolean) => Promise<void>
} {
  const held: ((ok: boolean) => void)[] = []
  const refused = { ok: false, error: 'request_failed' } as const
  const hold =
    <A extends unknown[], R extends Result<string>>(
      write: (...args: A) => Promise<R>
    ) =>
    (...args: A): Promise<R> =>
      new Promise<R>(resolve => {
        held.push(ok => {
          resolve(ok ? write(...args) : Promise.resolve(refused as R))
        })
      })
  repository.saveReaction = hold(repository.saveReaction.bind(repository))
  repository.saveRedaction = hold(repository.saveRedaction.bind(repository))
  return {
    answer: async ok => {
      await waitFor(() => {
        expect(held.length).toBeGreaterThan(0)
      })
      act(() => {
        held.shift()?.(ok)
      })
      await settle()
    }
  }
}

async function renderRoom(reactions: Reaction[]): Promise<{
  answer: (ok: boolean) => Promise<void>
}> {
  stubMediaBrowser()
  atDesktop()
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM, name: 'Team' })],
    infos: [INFO],
    messages: {
      [ROOM]: [
        aMessage({
          id: '$1',
          senderId: BOB,
          senderName: 'Bob',
          text: 'hello from Bob',
          sentAt: 1000,
          reactions
        })
      ]
    }
  })
  repository.syncState = 'ready'
  const server = holdWrites(repository)
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(ME),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  })
  renderWithTheme(
    <QueryClientProvider client={client}>
      <ChatAppProvider value={{ app, accountKey: ME, userId: ME }}>
        <I18nProvider lang="en">
          {withToasts(
            <ChatPane
              roomId={ROOM}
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
          )}
        </I18nProvider>
      </ChatAppProvider>
    </QueryClientProvider>
  )
  await screen.findByText('hello from Bob')
  await waitFor(() => {
    expect(client.isFetching()).toBe(0)
  })
  return server
}

/** The pill of an emoji under the message, null when there is none. */
const pillOf = (emoji: string): HTMLElement | null =>
  screen.queryByRole('button', {
    name: new RegExp(`^chat\\.reaction \\{"emoji":"${emoji}"`)
  })

const shown = (emoji: string): { isPressed: boolean; text: string } | null => {
  const pill = pillOf(emoji)
  return pill
    ? {
        isPressed: pill.getAttribute('aria-pressed') === 'true',
        text: pill.textContent.replace(/\s/g, '')
      }
    : null
}

const click = (element: HTMLElement | null): void => {
  if (!element) throw new Error('nothing to click')
  fireEvent.click(element)
}

describe('ChatPane, a reaction shows at once, before the server answers', () => {
  it('adds the user to a pill at once: pressed, its number one more', async () => {
    await renderRoom([given('👍', null, [BOB])])
    expect(shown('👍')).toEqual({ isPressed: false, text: '👍' })

    click(pillOf('👍'))
    await settle()

    // The server has not answered
    expect(shown('👍')).toEqual({ isPressed: true, text: '👍2' })
  })

  it('keeps the reaction once the server takes it, counted once', async () => {
    const server = await renderRoom([given('👍', null, [BOB])])
    click(pillOf('👍'))
    await settle()

    await server.answer(true)

    expect(shown('👍')).toEqual({ isPressed: true, text: '👍2' })
  })

  it('goes back to what it was when the server refuses it', async () => {
    const server = await renderRoom([given('👍', null, [BOB])])
    click(pillOf('👍'))
    await settle()
    expect(shown('👍')).toEqual({ isPressed: true, text: '👍2' })

    await server.answer(false)

    expect(shown('👍')).toEqual({ isPressed: false, text: '👍' })
  })

  it('takes the user out of a pill at once: no longer pressed, its number one less', async () => {
    await renderRoom([given('👍', '$mine', [BOB, ME])])
    expect(shown('👍')).toEqual({ isPressed: true, text: '👍2' })

    click(pillOf('👍'))
    await settle()

    expect(shown('👍')).toEqual({ isPressed: false, text: '👍' })
  })

  it('removes at once the pill the user alone gave, and brings it back when the server refuses', async () => {
    const server = await renderRoom([
      given('😂', null, [BOB]),
      given('👍', '$mine', [ME])
    ])

    click(pillOf('👍'))
    await settle()
    expect(pillOf('👍')).toBeNull()
    expect(shown('😂')).toEqual({ isPressed: false, text: '😂' })

    await server.answer(false)

    expect(shown('👍')).toEqual({ isPressed: true, text: '👍' })
  })

  it('shows at once a new pill for a quick reaction, pressed, and the quick reaction pressed too', async () => {
    await renderRoom([given('👍', null, [BOB])])
    const row = screen.getByRole('toolbar', { name: 'chat.quickReactions' })

    click(
      within(row).getByRole('button', { name: 'chat.react {"emoji":"😂"}' })
    )
    await settle()

    expect(shown('😂')).toEqual({ isPressed: true, text: '😂' })
    expect(shown('👍')).toEqual({ isPressed: false, text: '👍' })
    expect(
      within(screen.getByRole('toolbar', { name: 'chat.quickReactions' }))
        .getByRole('button', { name: 'chat.react {"emoji":"😂"}' })
        .getAttribute('aria-pressed')
    ).toBe('true')
  })
})
