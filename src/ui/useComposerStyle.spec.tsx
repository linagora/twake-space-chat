/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { AppearanceSettings } from './AppearanceSettings'
import { ConversationComposer } from './ConversationComposer'
import { ChatAppProvider } from './chatAppContext'

jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useLocation: () => ({ pathname: '/settings/appearance', search: '' })
}))
jest.mock('@/app/embedSignIn', () => ({ isEmbedded: () => false }))

const ME = '@me:twake.app'
const OTHER = '@other:twake.app'
const ROOM = '!room:localhost'

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  localStorage.clear()
})

beforeAll(() => {
  Object.assign(window, {
    matchMedia: (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined
    })
  })
})

beforeEach(() => {
  window.localStorage.clear()
})
afterEach(() => {
  jest.restoreAllMocks()
})

const roomComposer = (): React.ReactElement => (
  <ConversationComposer
    roomId={ROOM}
    placeholder="Message"
    messageActions={
      {
        composer: {
          key: 'composer',
          context: null,
          initialText: '',
          initialPicked: [],
          onPickedChange: () => undefined,
          onSend: () => undefined,
          onTextChange: () => undefined,
          editLatest: () => false
        }
      } as never
    }
    uploads={
      {
        composerFocus: { current: null },
        gif: { tab: null },
        attach: () => undefined,
        drive: { button: undefined },
        attachments: { composerAttachments: undefined, confirm: jest.fn() }
      } as never
    }
    botCommands={{ commands: [], suggest: () => [] }}
    messages={[]}
    report={() => undefined}
  />
)

interface Page {
  repository: InMemoryChatRepository
  answer: () => Promise<void>
  unmount: () => void
}

const loadPage = (
  options: {
    account?: string
    saved?: 'new' | 'compact'
    delayed?: boolean
  } = {}
): Page => {
  const repository = new InMemoryChatRepository({})
  if (options.saved) repository.composerStyle = options.saved
  let release: () => void = () => undefined
  if (options.delayed) {
    const read = repository.fetchComposerStyle.bind(repository)
    const gate = new Promise<void>(resolve => {
      release = resolve
    })
    repository.fetchComposerStyle = async () => {
      await gate
      return read()
    }
  }
  const account = options.account ?? ME
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })
  const { unmount } = renderWithTheme(
    <I18nProvider lang="en">
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ChatAppProvider value={{ app, accountKey: account, userId: account }}>
          {withToasts(
            <>
              <AppearanceSettings />
              {roomComposer()}
            </>
          )}
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
  return {
    repository,
    unmount,
    answer: async () => {
      await act(async () => {
        release()
        await Promise.resolve()
      })
    }
  }
}

const inRoom = (els: HTMLElement[]): HTMLElement[] =>
  els.filter(el => !el.closest('[inert]'))
const inRoomId = (testId: string): HTMLElement[] =>
  inRoom(screen.queryAllByTestId(testId))
const plusIsOutsideField = (): boolean => {
  const plus = inRoomId('composer-attach')
  return (
    plus.length > 0 &&
    plus.every(el => !el.closest('[data-testid="composer-field"]'))
  )
}

const isCompact = (): boolean => plusIsOutsideField()
const isRow = (): boolean =>
  inRoomId('composer-attach').length > 0 && !plusIsOutsideField()

const chooseCompactThenLeave = async (account = ME): Promise<void> => {
  const page = loadPage({ account })
  await waitFor(() => {
    expect(
      screen.getByTestId<HTMLInputElement>('composer-style-new').checked
    ).toBe(true)
  })
  fireEvent.click(screen.getByTestId('composer-style-compact'))
  await waitFor(() => {
    expect(page.repository.composerStyle).toBe('compact')
  })
  await waitFor(() => {
    expect(isCompact()).toBe(true)
  })
  page.unmount()
}

describe('the composer on a page load, before the account data answers', () => {
  it('is the compact one at the first render when « Compact » was chosen on this browser, never the row first', async () => {
    await chooseCompactThenLeave()

    const page = loadPage({ saved: 'compact', delayed: true })

    expect(isCompact()).toBe(true)
    await page.answer()
    await waitFor(() => {
      expect(isCompact()).toBe(true)
    })
  })

  it('switches to the row when the account data says « new », and remembers it for the next load', async () => {
    await chooseCompactThenLeave()

    const page = loadPage({ saved: 'new', delayed: true })
    expect(isCompact()).toBe(true)
    await page.answer()
    await waitFor(() => {
      expect(isRow()).toBe(true)
    })
    page.unmount()

    const next = loadPage({ saved: 'new', delayed: true })
    expect(isRow()).toBe(true)
    await next.answer()
  })

  it('is the new composer at once when nothing is remembered', async () => {
    const page = loadPage({ delayed: true })

    expect(isRow()).toBe(true)
    await page.answer()
    await waitFor(() => {
      expect(isRow()).toBe(true)
    })
  })

  it('is the new composer, without a crash, when the storage cannot be read', async () => {
    await chooseCompactThenLeave()
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage blocked')
    })

    const page = loadPage({ saved: 'compact', delayed: true })

    expect(isRow()).toBe(true)
    await page.answer()
    await waitFor(() => {
      expect(isCompact()).toBe(true)
    })
  })

  it('does not use the choice remembered for another account', async () => {
    await chooseCompactThenLeave(OTHER)

    const page = loadPage({ account: ME, delayed: true })

    expect(isRow()).toBe(true)
    await page.answer()
  })
})
