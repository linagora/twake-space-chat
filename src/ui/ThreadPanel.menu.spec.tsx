/** @jest-environment jsdom */
// The « … » menu of a thread window: resolve or reopen, follow or unfollow,
// mute or unmute. Each entry shows for the state it can change, saves the
// choice, and says so when the save fails.
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { useEffect, useState } from 'react'

import { aMessage, aRoom } from '@/test/builders'
import type * as Mocks from '@/test/chatPaneMocks'
import { renderWithTheme } from '@/test/renderWithTheme'

import { ThreadPanel } from './ThreadPanel'

jest.mock(
  'react-router',
  () => jest.requireActual<typeof Mocks>('@/test/chatPaneMocks').routerMock
)
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))
let mockResolution: unknown = { isResolved: false, canChange: true }
let mockFollow: unknown = { isFollowing: false, isMuted: false }
const mockSaveThreadPref = jest.fn<Promise<{ ok: boolean }>, unknown[]>()
const mockSaveThreadResolved = jest.fn<Promise<{ ok: boolean }>, unknown[]>()
const mockSetQueryData = jest.fn<undefined, unknown[]>()
const mockInvalidate = jest.fn<Promise<void>, unknown[]>()
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({
    app: {
      openAssistantPanel: null,
      tracking: { trackUiAction: jest.fn() },
      rooms: {
        fetchRoomList: () =>
          Promise.resolve([{ room: aRoom({ id: '!r:x', name: 'Design' }) }])
      },
      threads: {
        fetchThreadResolution: () => Promise.resolve(mockResolution),
        fetchThreadFollow: () => Promise.resolve(mockFollow),
        fetchThreadMessages: () =>
          Promise.resolve([aMessage({ id: '$t', text: 'Lunch?' })]),
        saveThreadPref: (...args: unknown[]) => mockSaveThreadPref(...args),
        saveThreadResolved: (...args: unknown[]) =>
          mockSaveThreadResolved(...args)
      }
    },
    accountKey: 'account'
  })
}))
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual<object>('@tanstack/react-query'),
  useQuery: ({ queryFn }: { queryFn?: () => unknown }) => {
    const [data, setData] = useState<unknown>(undefined)
    useEffect(() => {
      void Promise.resolve()
        .then(() => queryFn?.())
        .then(setData, () => undefined)
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
    return { data }
  },
  useQueryClient: () => ({
    setQueryData: (...args: unknown[]) => {
      mockSetQueryData(...args)
    },
    invalidateQueries: (...args: unknown[]) => mockInvalidate(...args)
  })
}))
jest.mock('./PinnedBar', () => ({ PinnedBar: () => null }))
jest.mock('./ThreadConversation', () => ({
  ThreadConversation: ({ problem }: { problem: string | null }) =>
    problem ? <p data-testid="composer-problem">{problem}</p> : null
}))

async function openMenu(): Promise<void> {
  await act(async () => {
    renderWithTheme(
      <ThreadPanel
        roomId="!r:x"
        threadId="$t"
        isFolded={false}
        onToggleExpanded={jest.fn()}
        onToggleFolded={jest.fn()}
        onClose={jest.fn()}
        onOpenProfile={jest.fn()}
        onOpenRoom={jest.fn()}
      />
    )
    await Promise.resolve()
    await Promise.resolve()
  })
  fireEvent.click(screen.getByTestId('thread-menu'))
}

async function click(testId: string): Promise<void> {
  await act(async () => {
    fireEvent.click(screen.getByTestId(testId))
    await Promise.resolve()
    await Promise.resolve()
  })
}

beforeEach(() => {
  mockResolution = { isResolved: false, canChange: true }
  mockFollow = { isFollowing: false, isMuted: false }
  mockSaveThreadPref.mockReset().mockResolvedValue({ ok: true })
  mockSaveThreadResolved.mockReset().mockResolvedValue({ ok: true })
  mockSetQueryData.mockClear()
  mockInvalidate.mockClear()
})

it('offers « mark resolved » on an open thread, and saves it as resolved', async () => {
  await openMenu()

  expect(screen.getByTestId('thread-resolve').textContent).toContain(
    'chat.markThreadResolved'
  )
  await click('thread-resolve')

  expect(mockSaveThreadResolved).toHaveBeenCalledWith(
    '!r:x',
    '$t',
    true,
    'pointer'
  )
  expect(mockSetQueryData).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({ isResolved: true })
  )
})

it('offers « reopen » on a resolved thread, and saves it as open', async () => {
  mockResolution = { isResolved: true, canChange: true }
  await openMenu()

  expect(screen.getByTestId('thread-resolve').textContent).toContain(
    'chat.reopenThread'
  )
  await click('thread-resolve')

  expect(mockSaveThreadResolved).toHaveBeenCalledWith(
    '!r:x',
    '$t',
    false,
    'pointer'
  )
  expect(mockSetQueryData).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({ isResolved: false })
  )
})

it('shows no resolve entry to someone who cannot change the resolution', async () => {
  mockResolution = { isResolved: false, canChange: false }
  await openMenu()

  expect(screen.queryByTestId('thread-resolve')).toBeNull()
})

it('says the thread could not be resolved when the save fails, and shows no change', async () => {
  mockSaveThreadResolved.mockResolvedValue({ ok: false })
  await openMenu()

  await click('thread-resolve')

  expect(screen.getByTestId('composer-problem').textContent).toBe(
    'chat.threadResolveFailed'
  )
  expect(mockSetQueryData).not.toHaveBeenCalled()
})

it('offers only « follow » on a thread not followed, with no mute', async () => {
  await openMenu()

  expect(screen.getByTestId('thread-follow').textContent).toContain(
    'chat.followThread'
  )
  expect(screen.queryByTestId('thread-mute')).toBeNull()
})

it('follows the thread, closes the menu and refreshes the threads and the activity', async () => {
  await openMenu()

  await click('thread-follow')

  expect(mockSaveThreadPref).toHaveBeenCalledWith(
    '!r:x',
    '$t',
    'follow',
    'pointer'
  )
  await waitFor(() => {
    expect(screen.queryByTestId('thread-follow')).toBeNull()
  })
  expect(mockSetQueryData).toHaveBeenCalledWith(expect.anything(), {
    isFollowing: true,
    isMuted: false
  })
  expect(mockInvalidate).toHaveBeenCalledTimes(2)
})

it('offers « unfollow » and « mute » on a followed thread', async () => {
  mockFollow = { isFollowing: true, isMuted: false }
  await openMenu()

  expect(screen.getByTestId('thread-follow').textContent).toContain(
    'chat.unfollowThread'
  )
  expect(screen.getByTestId('thread-mute').textContent).toContain(
    'chat.muteThread'
  )
})

it('unfollows the thread and closes the menu', async () => {
  mockFollow = { isFollowing: true, isMuted: false }
  await openMenu()

  await click('thread-follow')

  expect(mockSaveThreadPref).toHaveBeenCalledWith(
    '!r:x',
    '$t',
    'unfollow',
    'pointer'
  )
  await waitFor(() => {
    expect(screen.queryByTestId('thread-follow')).toBeNull()
  })
  expect(mockSetQueryData).toHaveBeenCalledWith(expect.anything(), {
    isFollowing: false,
    isMuted: false
  })
})

it('mutes a followed thread and closes the menu', async () => {
  mockFollow = { isFollowing: true, isMuted: false }
  await openMenu()

  await click('thread-mute')

  expect(mockSaveThreadPref).toHaveBeenCalledWith(
    '!r:x',
    '$t',
    'mute',
    'pointer'
  )
  await waitFor(() => {
    expect(screen.queryByTestId('thread-mute')).toBeNull()
  })
  expect(mockSetQueryData).toHaveBeenCalledWith(expect.anything(), {
    isFollowing: true,
    isMuted: true
  })
})

it('offers « unmute » on a muted thread, which goes back to following', async () => {
  mockFollow = { isFollowing: true, isMuted: true }
  await openMenu()

  expect(screen.getByTestId('thread-mute').textContent).toContain(
    'chat.unmuteThread'
  )
  await click('thread-mute')

  expect(mockSaveThreadPref).toHaveBeenCalledWith(
    '!r:x',
    '$t',
    'follow',
    'pointer'
  )
  expect(mockSetQueryData).toHaveBeenCalledWith(expect.anything(), {
    isFollowing: true,
    isMuted: false
  })
})

it('shows no follow entry while the follow state is unknown', async () => {
  mockFollow = undefined
  await openMenu()

  expect(screen.queryByTestId('thread-follow')).toBeNull()
  expect(screen.queryByTestId('thread-mute')).toBeNull()
})

it('says following failed when the save fails, and shows no change', async () => {
  mockSaveThreadPref.mockResolvedValue({ ok: false })
  await openMenu()

  await click('thread-follow')

  expect(screen.getByTestId('composer-problem').textContent).toBe(
    'chat.threadFollowFailed'
  )
  expect(mockSetQueryData).not.toHaveBeenCalled()
  expect(mockInvalidate).not.toHaveBeenCalled()
})

it('marks the title as resolved only once the thread is known to be resolved', async () => {
  mockResolution = undefined
  await openMenu()

  expect(screen.queryByLabelText('chat.threadResolved')).toBeNull()
})

it('marks the title of a resolved thread', async () => {
  mockResolution = { isResolved: true, canChange: false }
  await openMenu()

  expect(screen.getByLabelText('chat.threadResolved')).toBeTruthy()
})
