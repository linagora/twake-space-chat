/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { type Room } from '@/domain/room'
import { aMessage, aRoom } from '@/test/builders'
import { renderWithTheme } from '@/test/renderWithTheme'

import { ForwardDialog } from './MessageDialogs'
import { chatKeys } from './queries'

jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, options?: { name?: string }) =>
      options?.name === undefined ? key : `${key} ${options.name}`,
    lang: 'en'
  })
}))
const mockApp = {
  tracking: { trackUiAction: () => undefined },
  rooms: { fetchRoomList: () => Promise.resolve([]) },
  messages: {
    forwardMessage: jest.fn(
      (): Promise<{ ok: true } | { ok: false; error: string }> =>
        Promise.resolve({ ok: true })
    )
  }
}
// jest.config resets every mock before each test
beforeEach(() => {
  mockApp.messages.forwardMessage.mockResolvedValue({ ok: true })
})
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({ app: mockApp, accountKey: 'account' })
}))
jest.mock('./PersonAvatar', () => ({ PersonAvatar: () => null }))

const entryOf = (room: Partial<Room>): RoomListEntry => ({
  room: aRoom(room),
  unread: { unreadCount: 0, mentionCount: 0 },
  lastActivityAt: 1,
  lastMessage: null,
  notificationLevel: 'all'
})

const alpha = entryOf({ id: '!alpha', name: 'Projet Alpha', isSpace: true })
const beta = entryOf({ id: '!beta', name: 'Projet Beta', isSpace: true })
const alphaGeneral = entryOf({
  id: '!alpha-general',
  name: 'General',
  parentSpaceIds: ['!alpha']
})
const betaGeneral = entryOf({
  id: '!beta-general',
  name: 'General',
  parentSpaceIds: ['!beta']
})
const lobby = entryOf({ id: '!lobby', name: 'Lobby' })

function openForward(
  entries: readonly RoomListEntry[],
  onDone: (notice: string) => void = () => undefined
): void {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } }
  })
  client.setQueryData(chatKeys.rooms('account'), entries)
  renderWithTheme(
    <QueryClientProvider client={client}>
      <ForwardDialog
        roomId="!from"
        messages={[aMessage({ id: '$m' })]}
        onClose={() => undefined}
        onDone={onDone}
      />
    </QueryClientProvider>
  )
}

const row = (name: string): HTMLElement =>
  screen.getByRole('checkbox', { name })

describe('ForwardDialog, the space of a channel', () => {
  it('tells two channels called General apart by the name of their space', () => {
    openForward([alpha, beta, alphaGeneral, betaGeneral])

    expect(row('General (Projet Alpha)')).not.toBeNull()
    expect(row('General (Projet Beta)')).not.toBeNull()
  })

  it('shows a room outside any space by its name alone', () => {
    openForward([alpha, alphaGeneral, lobby])

    expect(row('Lobby')).not.toBeNull()
  })

  it('never shows a space beside a direct room', () => {
    const direct = entryOf({
      id: '!dm',
      name: 'Bob',
      kind: 'direct',
      directUserId: '@bob:t',
      parentSpaceIds: ['!alpha']
    })
    openForward([alpha, direct])

    expect(row('Bob')).not.toBeNull()
  })

  it('shows the name alone when the space is not in the list', () => {
    const orphan = entryOf({
      id: '!orphan',
      name: 'Orphan',
      parentSpaceIds: ['!unknown']
    })
    openForward([orphan])

    expect(row('Orphan')).not.toBeNull()
  })

  it('names the first parent that is a space of the list', () => {
    const notSpace = entryOf({ id: '!plain', name: 'Plain room' })
    const channel = entryOf({
      id: '!channel',
      name: 'Design',
      parentSpaceIds: ['!unknown', '!plain', '!beta', '!alpha']
    })
    openForward([alpha, beta, notSpace, channel])

    expect(row('Design (Projet Beta)')).not.toBeNull()
  })

  it('lists the channels of a space when its name is typed', () => {
    openForward([alpha, beta, alphaGeneral, betaGeneral, lobby])

    fireEvent.change(screen.getByTestId('forward-filter'), {
      target: { value: 'Projet Alpha' }
    })

    expect(row('General (Projet Alpha)')).not.toBeNull()
    expect(
      screen.queryByRole('checkbox', { name: 'General (Projet Beta)' })
    ).toBeNull()
    expect(screen.queryByRole('checkbox', { name: 'Lobby' })).toBeNull()
  })

  it('names the channel with its space in the notice once forwarded', async () => {
    const onDone = jest.fn()
    openForward([alpha, alphaGeneral], onDone)

    fireEvent.click(row('General (Projet Alpha)'))
    fireEvent.click(screen.getByTestId('forward-send'))

    await waitFor(() => {
      expect(onDone).toHaveBeenCalledWith(
        'chat.forwarded General (Projet Alpha)'
      )
    })
  })

  it('says the forward failed when it did not go through', async () => {
    mockApp.messages.forwardMessage.mockResolvedValue({
      ok: false,
      error: 'request_failed'
    })
    const onDone = jest.fn()
    openForward([alpha, alphaGeneral], onDone)

    fireEvent.click(row('General (Projet Alpha)'))
    fireEvent.click(screen.getByTestId('forward-send'))

    await waitFor(() => {
      expect(onDone).toHaveBeenCalledWith('chat.actionFailed')
    })
    expect(onDone).not.toHaveBeenCalledWith(
      'chat.forwarded General (Projet Alpha)'
    )
  })
})
