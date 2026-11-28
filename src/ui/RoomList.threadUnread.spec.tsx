/** @jest-environment jsdom */
// Clément, 2026-11-27: the number on a room row mixed the messages of the
// main timeline and the replies of followed threads. Opening the room reads
// the main timeline only (D575), so the number stayed and nothing said why.
// The row now tells them apart:
// - main timeline unread only: the number, of the main timeline alone;
// - followed thread unread only: a thread icon in the badge's place;
// - both: the icon and the number.
// Grey for a « mentions only » room (D187), « @ » kept for a mention, the
// dot of « Mark as unread » (D615) only when nothing else shows, the same on
// a folded section. The totals still count the thread replies.
// A folded space (Clément, 2026-11-28, option A) draws no badge: its summary
// says « 4 rooms · 2 unread · @ », the followed thread replies counted in
// « N unread », « @ » only with a mention under it.
//
// From the port to the screen: the read state of a room goes through the use
// cases into the real list. The thread icon is found as the badge is, a named
// picture (`role="img"`), whose name says there are unread thread replies.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

import { I18n } from 'twake-i18n'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { makeFetchRoomList } from '@/application/useCases/fetchRoomList'
import {
  makeMarkRoomAsRead,
  makeReadOnScreen
} from '@/application/useCases/markRoomAsRead'
import {
  computeTotalUnread,
  isRoomUnread,
  MAIN_TIMELINE,
  NO_FLAGS,
  shownUnreadCount,
  type RoomFlags,
  type RoomReadState,
  type ThreadReadState
} from '@/domain/readState'
import { type Room } from '@/domain/room'
import de from '@/locales/de.json'
import en from '@/locales/en.json'
import es from '@/locales/es.json'
import fr from '@/locales/fr.json'
import itLocale from '@/locales/it.json'
import ru from '@/locales/ru.json'
import vi from '@/locales/vi.json'
import { GREY } from '@/test/badge'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { RoomList } from './RoomList'
import { chatKeys } from './queries'

// react-router 8 is ES modules only, which Jest cannot run as CommonJS
jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/', search: '', state: null }),
  useMatch: () => null,
  useNavigate: () => () => undefined
}))
const mockApp = {
  tracking: { trackUiAction: () => undefined },
  notifications: {
    fetchDoNotDisturb: () => Promise.resolve(false),
    saveDoNotDisturb: () => Promise.resolve({ ok: true }),
    subscribeDoNotDisturb: () => () => undefined
  },
  contacts: { searchContacts: null },
  messages: { searchAllMessages: () => Promise.resolve([]) },
  rooms: {
    fetchRoomList: () => Promise.resolve([]),
    fetchSyncState: () => Promise.resolve('ready'),
    fetchRoomListProgress: () =>
      Promise.resolve({ shown: 20, total: 20, isLoadingMore: false }),
    fetchPublicRooms: () => Promise.resolve([]),
    fetchSpaceChildren: () => Promise.resolve([]),
    loadMoreRooms: () => Promise.resolve(),
    searchAllRooms: () => Promise.resolve()
  }
}
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({ app: mockApp, accountKey: 'account' })
}))
jest.mock('./useMyBot', () => ({ useMyAssistantRoomId: () => null }))
jest.mock('./useFolders', () => ({
  useFolders: () => ({ folders: [] }),
  folderLabel: (folder: { name: string }) => folder.name,
  folderEditPath: () => ''
}))
jest.mock('./displayPreferences', () => ({
  useDisplayPreferences: () => ({
    density: 'comfortable',
    clock: '24h',
    roomOrder: 'recent'
  })
}))
jest.mock('./drafts', () => ({
  draftKey: (roomId: string) => roomId,
  readDraft: () => '',
  useDraftsVersion: () => 0
}))
const mockNoCalls = new Map()
jest.mock('./VoiceRooms', () => ({
  useVoiceCalls: () => mockNoCalls,
  useToggleVoiceRoom: () => ({ toggle: () => undefined, error: null }),
  VoiceParticipants: () => null
}))
jest.mock('./PersonAvatar', () => ({ PersonAvatar: () => null }))
jest.mock('./RoomRowMenu', () => ({ RoomRowMenu: () => null }))
jest.mock('./InvitesSection', () => ({ InvitesSection: () => null }))
jest.mock('@/ds/SidebarHeader/SidebarHeader', () => ({
  SidebarHeader: () => null
}))

type Level = RoomFlags['notificationLevel']

/** A thread with unread replies, followed unless said otherwise. */
const thread = (
  threadId: string,
  unreadCount: number,
  overrides: Partial<ThreadReadState> = {}
): ThreadReadState => ({
  threadId,
  unreadCount,
  mentionCount: 0,
  latestEventId: `${threadId}-last`,
  isParticipating: true,
  ...overrides
})

/** A muted thread, as the adapter reads it: it counts nothing (D60). */
const mutedThread = (threadId: string): ThreadReadState =>
  thread(threadId, 0, { isMuted: true })

interface Seed {
  name: string
  main?: number
  mainMentions?: number
  threads?: ThreadReadState[]
  level?: Level
  flags?: Partial<RoomFlags>
  room?: Partial<Room>
}

const stateOf = (seed: Seed): RoomReadState => ({
  roomId: `!${seed.name}`,
  main: {
    unreadCount: seed.main ?? 0,
    mentionCount: seed.mainMentions ?? 0,
    latestEventId: `${seed.name}-main-last`
  },
  threads: seed.threads ?? []
})

function repositoryOf(seeds: Seed[]): InMemoryChatRepository {
  const repository = new InMemoryChatRepository({
    rooms: seeds.map(seed =>
      aRoom({ id: `!${seed.name}`, name: seed.name, ...seed.room })
    ),
    readStates: seeds.map(stateOf),
    // The first seed is the most recently active
    messages: Object.fromEntries(
      seeds.map((seed, index) => [
        `!${seed.name}`,
        [aMessage({ id: `$${seed.name}`, sentAt: 1_000_000 - index })]
      ])
    )
  })
  for (const seed of seeds) {
    repository.flags.set(`!${seed.name}`, {
      ...NO_FLAGS,
      notificationLevel: seed.level ?? 'all',
      ...seed.flags
    })
  }
  return repository
}

const fetchList = (
  repository: InMemoryChatRepository
): Promise<readonly RoomListEntry[]> =>
  makeFetchRoomList({ ...chatPorts(repository) })()

const DICTIONARIES = { de, en, es, fr, it: itLocale, ru, vi }

interface Shown {
  /** Reads the repository again, as the app does on a change. */
  refresh: () => Promise<void>
  unmount: () => void
}

async function show(
  repository: InMemoryChatRepository,
  lang: keyof typeof DICTIONARIES = 'en'
): Promise<Shown> {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } }
  })
  client.setQueryData(chatKeys.rooms('account'), await fetchList(repository))
  client.setQueryData(chatKeys.sync('account'), 'ready')
  const { unmount } = renderWithTheme(
    <I18n
      lang={lang}
      defaultLang="en"
      dictRequire={() => DICTIONARIES[lang]}
      polyglot={null}
      context={null}
    >
      <QueryClientProvider client={client}>
        <RoomList />
      </QueryClientProvider>
    </I18n>
  )
  await screen.findAllByTestId('room-name')
  return {
    refresh: async () => {
      const list = await fetchList(repository)
      act(() => {
        client.setQueryData(chatKeys.rooms('account'), list)
      })
    },
    unmount
  }
}

/** The item of the list that holds the row of this room or space. */
function rowOf(name: string): HTMLElement {
  const title = screen
    .getAllByTestId('room-name')
    .find(element => element.textContent === name)
  const item = title?.closest('li')
  if (!item) throw new Error(`No row for ${name}`)
  return item
}

/** The name that says « unread thread replies », in English. */
const THREAD_NAME = /^(?=.*unread)(?=.*thread)(?=.*repl)/i

const threadIcon = (scope: HTMLElement): HTMLElement | null =>
  within(scope).queryByRole('img', { name: THREAD_NAME })

/** Every count written there: « 3 », « 99+ ». */
const counts = (scope: HTMLElement): (string | null)[] =>
  within(scope)
    .queryAllByText(/^\d+\+?$/)
    .map(element => element.textContent)

const mentionMark = (scope: HTMLElement): HTMLElement | null =>
  within(scope).queryByText('@')

const dot = (scope: HTMLElement): HTMLElement | null =>
  within(scope).queryByTestId('unread-dot')

/** What the row says about unread messages, in one value. */
const badgesOf = (
  scope: HTMLElement
): {
  counts: (string | null)[]
  thread: boolean
  mention: boolean
  dot: boolean
} => ({
  counts: counts(scope),
  thread: threadIcon(scope) !== null,
  mention: mentionMark(scope) !== null,
  dot: dot(scope) !== null
})

const NOTHING = { counts: [], thread: false, mention: false, dot: false }
const THREAD_ONLY = { ...NOTHING, thread: true }
const countOnly = (
  count: number
): { counts: string[]; thread: boolean; mention: boolean; dot: boolean } => ({
  ...NOTHING,
  counts: [String(count)]
})
const both = (count: number): ReturnType<typeof countOnly> => ({
  ...countOnly(count),
  thread: true
})

/**
 * The blue or red of the palette. Not `text-primary`: the text colour of a
 * grey badge (D187).
 */
const ACCENT = /palette-(primary|error)-/

/** The colours an indicator is drawn with, what it holds included. */
const coloursOf = (element: HTMLElement): string =>
  [element, ...element.querySelectorAll('*')]
    .map(part => {
      const style = getComputedStyle(part)
      return [
        style.color,
        style.backgroundColor,
        style.fill,
        part.getAttribute('fill') ?? ''
      ].join(' ')
    })
    .join('|')

beforeEach(() => {
  // jsdom has no User Timing: the mark of the time to the room list
  performance.getEntriesByName = () => []
  performance.mark = () => ({}) as PerformanceMark
  localStorage.clear()
})

describe('a room row tells the main timeline from the followed threads', () => {
  it('main timeline unread only: its number, no thread icon', async () => {
    await show(repositoryOf([{ name: 'Design', main: 3 }]))

    expect(badgesOf(rowOf('Design'))).toEqual(countOnly(3))
    expect(
      within(rowOf('Design')).getByRole('img', { name: '3 unread messages' })
    ).toBeTruthy()
  })

  it('followed thread unread only: a thread icon, no number, no dot', async () => {
    await show(repositoryOf([{ name: 'Design', threads: [thread('$a', 2)] }]))

    expect(badgesOf(rowOf('Design'))).toEqual(THREAD_ONLY)
  })

  it('both: the thread icon and the number of the main timeline alone', async () => {
    await show(
      repositoryOf([
        {
          name: 'Design',
          main: 3,
          threads: [thread('$a', 2), thread('$b', 4)]
        }
      ])
    )

    expect(badgesOf(rowOf('Design'))).toEqual(both(3))
    // Not even read out: the number is never the sum, 9
    expect(
      within(rowOf('Design')).queryAllByRole('img', { name: /9/ })
    ).toHaveLength(0)
  })

  it('a thread the user does not follow shows no thread icon', async () => {
    await show(
      repositoryOf([
        {
          name: 'Quiet',
          threads: [thread('$a', 2, { isParticipating: false })]
        },
        {
          name: 'Design',
          main: 1,
          threads: [thread('$b', 2, { isParticipating: false })]
        }
      ])
    )

    expect(badgesOf(rowOf('Quiet'))).toEqual(NOTHING)
    expect(badgesOf(rowOf('Design'))).toEqual(countOnly(1))
  })

  it('a muted thread shows no thread icon, another followed one still does', async () => {
    await show(
      repositoryOf([
        { name: 'Muted', threads: [mutedThread('$a')] },
        {
          name: 'Design',
          threads: [mutedThread('$b'), thread('$c', 1)]
        }
      ])
    )

    expect(badgesOf(rowOf('Muted'))).toEqual(NOTHING)
    expect(badgesOf(rowOf('Design'))).toEqual(THREAD_ONLY)
  })

  it('a followed thread with nothing unread shows no thread icon', async () => {
    await show(
      repositoryOf([{ name: 'Design', main: 1, threads: [thread('$a', 0)] }])
    )

    expect(badgesOf(rowOf('Design'))).toEqual(countOnly(1))
  })
})

describe('a mention keeps its « @ »', () => {
  it.each([
    ['in the main timeline, beside unread threads', true, 1],
    ['in a followed thread', true, 0],
    ['in a thread the user does not follow', false, 0]
  ])('%s', async (_, isParticipating, mainMentions) => {
    await show(
      repositoryOf([
        {
          name: 'Design',
          main: mainMentions,
          mainMentions,
          threads: [
            thread('$a', 2, {
              isParticipating,
              mentionCount: 1 - mainMentions
            })
          ]
        }
      ])
    )

    expect(mentionMark(rowOf('Design'))).not.toBeNull()
    expect(counts(rowOf('Design'))).toEqual([])
  })

  it('in a thread the user does not follow: « @ » with no thread icon', async () => {
    await show(
      repositoryOf([
        {
          name: 'Design',
          threads: [
            thread('$a', 2, { isParticipating: false, mentionCount: 1 })
          ]
        }
      ])
    )

    expect(badgesOf(rowOf('Design'))).toEqual({ ...NOTHING, mention: true })
  })
})

describe('a « mentions only » room: the same shapes, in grey', () => {
  const rooms = (): InMemoryChatRepository =>
    repositoryOf([
      { name: 'Loud', threads: [thread('$l', 2)] },
      {
        name: 'MutedThread',
        level: 'mentions',
        threads: [thread('$a', 2)]
      },
      {
        name: 'MutedBoth',
        level: 'mentions',
        main: 3,
        threads: [thread('$b', 2)]
      },
      { name: 'MutedMain', level: 'mentions', main: 4 }
    ])

  it('followed thread unread only: the thread icon, no number', async () => {
    await show(rooms())

    expect(badgesOf(rowOf('MutedThread'))).toEqual(THREAD_ONLY)
  })

  it('both: the thread icon and the number of the main timeline alone', async () => {
    await show(rooms())

    expect(badgesOf(rowOf('MutedBoth'))).toEqual(both(3))
  })

  it('main timeline unread only: its number, as today', async () => {
    await show(rooms())

    expect(badgesOf(rowOf('MutedMain'))).toEqual(countOnly(4))
  })

  it('draws the thread icon in grey, not in the blue of a room that counts', async () => {
    await show(rooms())
    const muted = threadIcon(rowOf('MutedThread'))
    const loud = threadIcon(rowOf('Loud'))
    if (!muted || !loud) throw new Error('A thread icon is missing')

    expect(coloursOf(muted)).not.toMatch(ACCENT)
    expect(coloursOf(muted)).not.toBe(coloursOf(loud))
  })

  it('draws the number beside it on grey', async () => {
    await show(rooms())
    const row = rowOf('MutedBoth')
    expect(threadIcon(row)).not.toBeNull()

    const number = within(row).getByText('3')
    const badge = number.closest<HTMLElement>('[role="img"]') ?? number

    expect(coloursOf(badge)).toContain(GREY)
    expect(coloursOf(badge)).not.toMatch(ACCENT)
  })
})

describe('a room at « Nothing »', () => {
  it('shows nothing, thread replies included', async () => {
    await show(
      repositoryOf([
        {
          name: 'Silent',
          level: 'none',
          main: 3,
          threads: [thread('$a', 2)]
        }
      ])
    )

    expect(badgesOf(rowOf('Silent'))).toEqual(NOTHING)
  })

  it.each<Level>(['none', 'mentions'])(
    'with « Badge every new message » (level %s): the same shapes',
    async level => {
      const badged = { badgeEveryMessage: true }
      await show(
        repositoryOf([
          {
            name: 'Threads',
            level,
            flags: badged,
            threads: [thread('$a', 2)]
          },
          {
            name: 'Both',
            level,
            flags: badged,
            main: 3,
            threads: [thread('$b', 2)]
          }
        ])
      )

      expect(badgesOf(rowOf('Threads'))).toEqual(THREAD_ONLY)
      expect(badgesOf(rowOf('Both'))).toEqual(both(3))
    }
  )
})

describe('the dot of « Mark as unread » shows only when nothing else does', () => {
  const marked = { isMarkedUnread: true }

  it.each<Level>(['all', 'mentions'])(
    'an unread thread takes its place (level %s)',
    async level => {
      await show(
        repositoryOf([
          {
            name: 'Design',
            level,
            flags: marked,
            threads: [thread('$a', 2)]
          }
        ])
      )

      expect(badgesOf(rowOf('Design'))).toEqual(THREAD_ONLY)
    }
  )

  it('shows with only a muted thread or one not followed unread', async () => {
    await show(
      repositoryOf([
        {
          name: 'Design',
          flags: marked,
          threads: [
            mutedThread('$a'),
            thread('$b', 2, { isParticipating: false })
          ]
        }
      ])
    )

    expect(badgesOf(rowOf('Design'))).toEqual({ ...NOTHING, dot: true })
  })

  it('shows in a room at « Nothing » with unread thread replies', async () => {
    await show(
      repositoryOf([
        {
          name: 'Silent',
          level: 'none',
          flags: marked,
          threads: [thread('$a', 2)]
        }
      ])
    )

    expect(badgesOf(rowOf('Silent'))).toEqual({ ...NOTHING, dot: true })
  })
})

describe('a folded space follows the same shapes', () => {
  const SPACE: Seed = { name: 'Projet', room: { isSpace: true } }
  const channel = (seed: Seed): Seed => ({
    ...seed,
    room: { parentSpaceIds: ['!Projet'] }
  })

  async function showFolded(channels: Seed[]): Promise<{
    shown: Shown
    repository: InMemoryChatRepository
  }> {
    const repository = repositoryOf([SPACE, ...channels.map(channel)])
    const shown = await show(repository)
    fireEvent.click(
      within(rowOf('Projet')).getByRole('button', { expanded: true })
    )
    await waitFor(() => {
      expect(screen.queryByText(channels[0]?.name ?? '')).toBeNull()
    })
    return { shown, repository }
  }

  /** The line under the name of the folded space. */
  const summary = (): HTMLElement =>
    within(rowOf('Projet')).getByTestId('space-summary')

  /** The « @ » of the summary, named as the « @ » badge of a row is. */
  const mentionIn = (scope: HTMLElement): HTMLElement | null =>
    within(scope)
      .queryAllByRole('img', { name: /mention/i })
      .find(element => element.textContent === '@') ?? null

  /** The space row itself draws no badge: its summary tells it all. */
  const expectNoMarks = (): void => {
    const row = rowOf('Projet')
    expect(threadIcon(row)).toBeNull()
    expect(counts(row)).toEqual([])
    expect(within(row).queryByTestId('unread-badge')).toBeNull()
    expect(dot(row)).toBeNull()
  }

  it('unread threads only under it: their replies in « N unread », no thread icon', async () => {
    await showFolded([
      { name: 'Annonces', threads: [thread('$a', 2)] },
      { name: 'Dev', threads: [thread('$b', 1)] }
    ])

    expect(summary().textContent).toBe('2 rooms · 3 unread')
    expectNoMarks()
  })

  it('both under it: the main timelines and the followed replies in one sum', async () => {
    await showFolded([
      { name: 'Annonces', main: 2, threads: [thread('$a', 4)] },
      { name: 'Dev', main: 3 }
    ])

    expect(summary().textContent).toBe('2 rooms · 9 unread')
    expectNoMarks()
  })

  it('only threads not followed or muted under it: no unread', async () => {
    await showFolded([
      {
        name: 'Annonces',
        threads: [
          thread('$a', 4, { isParticipating: false }),
          mutedThread('$b')
        ]
      }
    ])

    expect(summary().textContent).toBe('1 room')
    expectNoMarks()
  })

  it('the replies of a room at « Nothing » leave the sum whole', async () => {
    await showFolded([
      { name: 'Annonces', main: 3 },
      { name: 'Silent', level: 'none', threads: [thread('$a', 2)] }
    ])

    expect(summary().textContent).toBe('2 rooms · 3 unread')
  })

  it('no mention under it: no « @ »', async () => {
    await showFolded([{ name: 'Annonces', main: 2 }])

    expect(summary().textContent).not.toContain('@')
    expect(mentionIn(rowOf('Projet'))).toBeNull()
  })

  it('a mention in a room under it: « · @ » after the unread, named a mention', async () => {
    await showFolded([
      { name: 'Annonces', main: 2, mainMentions: 1 },
      { name: 'Dev', main: 1 }
    ])

    expect(summary().textContent).toBe('2 rooms · 3 unread · @')
    expect(mentionIn(summary())).not.toBeNull()
    expectNoMarks()
  })

  it('a mention in a thread under it: « @ » too', async () => {
    await showFolded([
      { name: 'Annonces', threads: [thread('$a', 2, { mentionCount: 1 })] }
    ])

    expect(summary().textContent).toBe('1 room · 2 unread · @')
    expect(mentionIn(summary())).not.toBeNull()
  })

  it('« N unread » in primary and « @ » in the mention colour, each its own element', async () => {
    await showFolded([{ name: 'Annonces', main: 2, mainMentions: 1 }])

    const unread = within(summary()).getByText('2 unread')
    const mention = mentionIn(summary())
    if (!mention) throw new Error('no « @ »')
    expect(unread.contains(mention)).toBe(false)
    expect(mention.contains(unread)).toBe(false)
    expect(coloursOf(unread)).toMatch(/palette-primary-/)
    expect(coloursOf(mention)).toMatch(/palette-error-/)
    expect(coloursOf(unread)).not.toMatch(/palette-error-/)
  })

  it('a reply arriving in a followed thread while folded raises « N unread »', async () => {
    const { shown, repository } = await showFolded([
      { name: 'Annonces', main: 3 }
    ])
    expect(summary().textContent).toBe('1 room · 3 unread')
    // The same room, with one followed thread more
    const next = repositoryOf([
      SPACE,
      channel({ name: 'Annonces', main: 3, threads: [thread('$a', 2)] })
    ])
    repository.fetchRoomReadStates = next.fetchRoomReadStates.bind(next)

    await shown.refresh()

    await waitFor(() => {
      expect(summary().textContent).toBe('1 room · 5 unread')
    })
    expectNoMarks()
  })

  it('a mention arriving while folded adds « @ »', async () => {
    const { shown, repository } = await showFolded([
      { name: 'Annonces', main: 1 }
    ])
    expect(mentionIn(rowOf('Projet'))).toBeNull()
    const next = repositoryOf([
      SPACE,
      channel({ name: 'Annonces', main: 2, mainMentions: 1 })
    ])
    repository.fetchRoomReadStates = next.fetchRoomReadStates.bind(next)

    await shown.refresh()

    await waitFor(() => {
      expect(summary().textContent).toBe('1 room · 2 unread · @')
    })
  })
})

describe('a folded section follows the same shapes', () => {
  const filed = (seed: Seed): Seed => ({
    ...seed,
    flags: { tag: 'low_priority' }
  })

  async function foldedSection(seeds: Seed[]): Promise<HTMLElement> {
    await show(repositoryOf(seeds.map(filed)))
    const title = screen.getByRole('heading', { name: /low priority/i })
    fireEvent.click(within(title).getByRole('button'))
    await waitFor(() => {
      expect(screen.queryByText(seeds[0]?.name ?? '')).toBeNull()
    })
    return screen.getByRole('heading', { name: /low priority/i })
  }

  it('unread threads only: the thread icon, no number', async () => {
    const title = await foldedSection([
      { name: 'Annonces', threads: [thread('$a', 2)] }
    ])

    expect(badgesOf(title)).toEqual(THREAD_ONLY)
  })

  it('both: the icon and the sum of the main timelines alone', async () => {
    const title = await foldedSection([
      { name: 'Annonces', main: 2, threads: [thread('$a', 4)] },
      { name: 'Dev', main: 3 }
    ])

    expect(badgesOf(title)).toEqual(both(5))
  })

  it('one mention: « @ », no number', async () => {
    const title = await foldedSection([
      { name: 'Dev', main: 1, mainMentions: 1 }
    ])

    expect(badgesOf(title)).toEqual({ ...NOTHING, mention: true })
  })

  it('the replies of a room that counts nothing leave the number whole', async () => {
    const title = await foldedSection([
      { name: 'Dev', main: 3 },
      { name: 'Silent', level: 'none', threads: [thread('$a', 2)] }
    ])

    expect(badgesOf(title)).toEqual(countOnly(3))
  })

  it('an open section shows no marks: its rows do', async () => {
    await show(
      repositoryOf([
        filed({ name: 'Dev', main: 3, threads: [thread('$a', 2)] })
      ])
    )

    expect(badgesOf(rowOf('Dev'))).toEqual(both(3))
    expect(
      badgesOf(screen.getByRole('heading', { name: /low priority/i }))
    ).toEqual(NOTHING)
  })

  it('main timelines only: the number, as today', async () => {
    const title = await foldedSection([{ name: 'Dev', main: 3 }])

    expect(badgesOf(title)).toEqual(countOnly(3))
  })
})

describe('reading', () => {
  const seed: Seed = {
    name: 'Design',
    main: 1,
    threads: [thread('$a', 2)]
  }
  const analytics = new InMemoryAnalytics()
  const shownUpTo = (
    threadId: string,
    eventId: string
  ): Parameters<ReturnType<typeof makeReadOnScreen>>[1] => ({
    threadId,
    shownId: eventId,
    orderedIds: [eventId],
    isAtEnd: true,
    isOpening: true
  })

  it('opening the room clears the number, then the thread clears the icon', async () => {
    const repository = repositoryOf([seed])
    const shown = await show(repository)
    const read = makeReadOnScreen({ ...chatPorts(repository), analytics })

    await act(() =>
      read('!Design', shownUpTo(MAIN_TIMELINE, 'Design-main-last'))
    )
    await shown.refresh()

    await waitFor(() => {
      expect(badgesOf(rowOf('Design'))).toEqual(THREAD_ONLY)
    })

    await act(() => read('!Design', shownUpTo('$a', '$a-last')))
    await shown.refresh()

    await waitFor(() => {
      expect(badgesOf(rowOf('Design'))).toEqual(NOTHING)
    })
  })

  it('« Mark as read » clears both', async () => {
    const repository = repositoryOf([seed])
    const shown = await show(repository)
    expect(badgesOf(rowOf('Design'))).toEqual(both(1))

    await act(() =>
      makeMarkRoomAsRead({ ...chatPorts(repository), analytics })(
        '!Design',
        'pointer'
      )
    )
    await shown.refresh()

    await waitFor(() => {
      expect(badgesOf(rowOf('Design'))).toEqual(NOTHING)
    })
  })

  // What the row menu (« Mark as read ») and the read on opening ask of a
  // row (D452): a thread alone still leaves it something to read
  it.each<Level>(['all', 'mentions'])(
    'a room with only an unread thread can still be read (level %s)',
    async level => {
      const [entry] = await fetchList(
        repositoryOf([{ name: 'Design', level, threads: [thread('$a', 2)] }])
      )
      if (!entry) throw new Error('No entry')

      expect(isRoomUnread(entry.unread, entry.silentCount)).toBe(true)
      expect(shownUnreadCount(entry)).toBeGreaterThan(0)
    }
  )
})

describe('the totals still count the thread replies', () => {
  it('sums the main timelines and the followed threads (Chat tab, spaces)', async () => {
    const list = await fetchList(
      repositoryOf([
        { name: 'Design', main: 3, threads: [thread('$a', 2)] },
        { name: 'Dev', threads: [thread('$b', 4)] },
        { name: 'Muted', level: 'mentions', threads: [thread('$c', 8)] }
      ])
    )

    expect(computeTotalUnread(list.map(entry => entry.unread))).toEqual(
      expect.objectContaining({ unreadCount: 9, mentionCount: 0 })
    )
  })
})

describe('the name of the thread icon, in the seven languages', () => {
  const iconName = async (lang: keyof typeof DICTIONARIES): Promise<string> => {
    const shown = await show(
      repositoryOf([{ name: 'Design', threads: [thread('$a', 2)] }]),
      lang
    )
    // A thread alone: the icon is the one named picture of the row
    const images = within(rowOf('Design')).getAllByRole('img')
    expect(images).toHaveLength(1)
    const name = images[0]?.getAttribute('aria-label') ?? ''
    expect(counts(rowOf('Design'))).toEqual([])
    shown.unmount()
    return name
  }

  it('says in English that there are unread thread replies', async () => {
    expect(await iconName('en')).toMatch(THREAD_NAME)
  })

  it.each(['de', 'es', 'fr', 'it', 'ru', 'vi'] as const)(
    'is translated in « %s »',
    async lang => {
      const english = await iconName('en')
      const translated = await iconName(lang)

      expect(translated).not.toBe('')
      expect(translated).not.toBe(english)
      // A sentence, not a key left untranslated
      expect(translated).toMatch(/\s/)
    }
  )
})
