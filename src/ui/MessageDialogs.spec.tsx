/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { type Attachment } from '@/domain/attachment'
import { type Message } from '@/domain/message'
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
  /** Undefined: the room list is not loaded yet. */
  entries: readonly RoomListEntry[] | undefined,
  onDone: (notice: string) => void = () => undefined,
  messages: readonly Message[] = [aMessage({ id: '$m' })]
): void {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } }
  })
  if (entries) client.setQueryData(chatKeys.rooms('account'), entries)
  renderWithTheme(
    <QueryClientProvider client={client}>
      <ForwardDialog
        roomId="!from"
        messages={messages}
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

const fileOf = (mimeType: string): Attachment => ({
  kind: 'image',
  name: 'file',
  mimeType,
  size: null,
  isEncrypted: false,
  dimensions: null,
  duration: null
})
const isListed = (name: string): boolean =>
  screen.queryByRole('checkbox', { name }) !== null
const sendButton = (): HTMLElement => screen.getByTestId('forward-send')

describe('ForwardDialog, the rooms one can forward to', () => {
  it('never lists a space', () => {
    openForward([alpha, lobby])

    expect(isListed('Projet Alpha')).toBe(false)
    expect(isListed('Lobby')).toBe(true)
  })

  it('never lists the room the message comes from', () => {
    openForward([entryOf({ id: '!from', name: 'Here' }), lobby])

    expect(isListed('Here')).toBe(false)
    expect(isListed('Lobby')).toBe(true)
  })

  it('never lists a room replaced by a newer one', () => {
    openForward([
      entryOf({ id: '!old', name: 'Old', replacedBy: '!new' }),
      lobby
    ])

    expect(isListed('Old')).toBe(false)
    expect(isListed('Lobby')).toBe(true)
  })

  it('never lists a direct room whose other member left', () => {
    const gone = entryOf({
      id: '!gone',
      name: 'Carol',
      kind: 'direct',
      directUserId: '@carol:t',
      isPeerGone: true
    })
    openForward([gone, lobby])

    expect(isListed('Carol')).toBe(false)
    expect(isListed('Lobby')).toBe(true)
  })

  it('hides the rooms whose GIFs are off when forwarding a GIF', () => {
    const noGifs = entryOf({ id: '!nogifs', name: 'No GIFs', gifsOff: true })
    openForward([noGifs, lobby], undefined, [
      aMessage({ id: '$gif', attachment: fileOf('image/gif') })
    ])

    expect(isListed('No GIFs')).toBe(false)
    expect(isListed('Lobby')).toBe(true)
  })

  it('keeps the rooms whose GIFs are off for a message without a GIF', () => {
    const noGifs = entryOf({ id: '!nogifs', name: 'No GIFs', gifsOff: true })
    openForward([noGifs], undefined, [
      aMessage({ id: '$png', attachment: fileOf('image/png') })
    ])

    expect(isListed('No GIFs')).toBe(true)
  })

  it('shows at most 50 rooms', () => {
    const many = Array.from({ length: 60 }, (_, index) =>
      entryOf({ id: `!r${String(index)}`, name: `Room ${String(index)}` })
    )
    openForward(many)

    expect(screen.getAllByRole('checkbox')).toHaveLength(50)
  })
})

describe('ForwardDialog, picking and forwarding', () => {
  it('lists no room and cannot forward while the room list loads', () => {
    openForward(undefined)

    expect(screen.queryAllByRole('checkbox')).toHaveLength(0)
    expect(sendButton()).toHaveProperty('disabled', true)
  })

  it('cannot forward while no room is picked', () => {
    openForward([lobby])

    expect(sendButton()).toHaveProperty('disabled', true)
  })

  it('makes each room one stop of the keyboard', () => {
    const design = entryOf({ id: '!design', name: 'Design' })
    openForward([lobby, design])

    const stops = Array.from(
      screen.getByTestId('forward-rooms').querySelectorAll<HTMLElement>('*')
    ).filter(element => element.tabIndex >= 0)
    expect(stops).toEqual([row('Lobby'), row('Design')])
  })

  it('ticks a room on a click and unticks it on a second one', () => {
    openForward([lobby])

    fireEvent.click(row('Lobby'))
    expect(row('Lobby').getAttribute('aria-checked')).toBe('true')
    expect(sendButton()).toHaveProperty('disabled', false)

    fireEvent.click(row('Lobby'))
    expect(row('Lobby').getAttribute('aria-checked')).toBe('false')
    expect(sendButton()).toHaveProperty('disabled', true)
  })

  it('sends every message to each room in turn, in the order they were ticked', async () => {
    const onDone = jest.fn()
    const design = entryOf({ id: '!design', name: 'Design' })
    openForward([lobby, design], onDone, [
      aMessage({ id: '$one' }),
      aMessage({ id: '$two' })
    ])

    fireEvent.click(row('Design'))
    fireEvent.click(row('Lobby'))
    fireEvent.click(sendButton())

    await waitFor(() => {
      expect(onDone).toHaveBeenCalledWith('chat.forwarded Design, Lobby')
    })
    expect(mockApp.messages.forwardMessage.mock.calls).toEqual([
      ['!from', '$one', '!design', 'pointer'],
      ['!from', '$two', '!design', 'pointer'],
      ['!from', '$one', '!lobby', 'pointer'],
      ['!from', '$two', '!lobby', 'pointer']
    ])
  })

  it('stops at the first forward that fails', async () => {
    mockApp.messages.forwardMessage.mockResolvedValue({
      ok: false,
      error: 'request_failed'
    })
    const onDone = jest.fn()
    const design = entryOf({ id: '!design', name: 'Design' })
    openForward([lobby, design], onDone, [
      aMessage({ id: '$one' }),
      aMessage({ id: '$two' })
    ])

    fireEvent.click(row('Design'))
    fireEvent.click(row('Lobby'))
    fireEvent.click(sendButton())

    await waitFor(() => {
      expect(onDone).toHaveBeenCalledWith('chat.actionFailed')
    })
    expect(mockApp.messages.forwardMessage.mock.calls).toEqual([
      ['!from', '$one', '!design', 'pointer']
    ])
  })
})
