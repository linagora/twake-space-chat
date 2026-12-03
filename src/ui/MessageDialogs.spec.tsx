/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import {
  type createElement as createElementType,
  type ReactElement
} from 'react'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { type Attachment } from '@/domain/attachment'
import { type Message, type MessageVersion } from '@/domain/message'
import { type Poll } from '@/domain/poll'
import { type Room } from '@/domain/room'
import { aMessage, aRoom } from '@/test/builders'
import { isolatesText } from '@/test/isolatesText'
import { renderWithTheme, themed } from '@/test/renderWithTheme'

import {
  ForwardDialog,
  MessageDialogs,
  type MessageDialog
} from './MessageDialogs'
import { saveDisplayPreferences } from './displayPreferences'
import { chatKeys } from './queries'

jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, options?: { name?: string }) =>
      options?.name === undefined ? key : `${key} ${options.name}`,
    lang: 'en'
  })
}))
type Outcome = { ok: true } | { ok: false; error: string }
const mockApp = {
  tracking: { trackUiAction: () => undefined },
  rooms: { fetchRoomList: () => Promise.resolve([]) },
  messages: {
    forwardMessage: jest.fn((): Promise<Outcome> =>
      Promise.resolve({ ok: true })
    ),
    reportMessage: jest.fn((): Promise<Outcome> =>
      Promise.resolve({ ok: true })
    ),
    fetchMessageVersions: jest.fn((): Promise<readonly MessageVersion[]> =>
      Promise.resolve([])
    )
  }
}
// jest.config resets every mock before each test
beforeEach(() => {
  mockApp.messages.forwardMessage.mockResolvedValue({ ok: true })
  mockApp.messages.reportMessage.mockResolvedValue({ ok: true })
  // A message the server knows has at least its current version
  mockApp.messages.fetchMessageVersions.mockResolvedValue([
    { text: 'Hello', sentAt: 0 }
  ])
})
afterEach(() => {
  saveDisplayPreferences({ clock: 'auto' })
})
// The poll form is lazy and heavy: a stand-in shows what it was given
jest.mock('./lazyPanels', () => {
  const { createElement } = jest.requireActual<{
    createElement: typeof createElementType
  }>('react')
  return {
    PollDialog: ({
      roomId,
      editing,
      onClose,
      onFailed
    }: {
      roomId: string
      editing: { pollId: string; poll: { question: string } }
      onClose: () => void
      onFailed: (notice: string) => void
    }) =>
      createElement(
        'div',
        { role: 'dialog', 'aria-label': 'poll editor' },
        `${roomId} ${editing.pollId} ${editing.poll.question}`,
        createElement('button', { onClick: onClose }, 'close poll'),
        createElement(
          'button',
          {
            onClick: () => {
              onFailed('poll failed')
            }
          },
          'fail poll'
        )
      )
  }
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
  messages: readonly Message[] = [aMessage({ id: '$m' })],
  onFailed: (notice: string) => void = () => undefined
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
        onFailed={onFailed}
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
    const onFailed = jest.fn()
    openForward([alpha, alphaGeneral], onDone, undefined, onFailed)

    fireEvent.click(row('General (Projet Alpha)'))
    fireEvent.click(screen.getByTestId('forward-send'))

    await waitFor(() => {
      expect(onFailed).toHaveBeenCalledWith('chat.actionFailed')
    })
    expect(onDone).not.toHaveBeenCalled()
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
    const onFailed = jest.fn()
    const design = entryOf({ id: '!design', name: 'Design' })
    openForward(
      [lobby, design],
      onDone,
      [aMessage({ id: '$one' }), aMessage({ id: '$two' })],
      onFailed
    )

    fireEvent.click(row('Design'))
    fireEvent.click(row('Lobby'))
    fireEvent.click(sendButton())

    await waitFor(() => {
      expect(onFailed).toHaveBeenCalledWith('chat.actionFailed')
    })
    expect(onDone).not.toHaveBeenCalled()
    expect(mockApp.messages.forwardMessage.mock.calls).toEqual([
      ['!from', '$one', '!design', 'pointer']
    ])
  })
})

function openDialog(
  dialog: MessageDialog,
  {
    onClose = () => undefined,
    onDone = () => undefined,
    onFailed = () => undefined,
    entries = []
  }: {
    onClose?: () => void
    onDone?: (notice: string) => void
    onFailed?: (notice: string) => void
    entries?: readonly RoomListEntry[]
  } = {}
): { renderAgain: () => void } {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } }
  })
  client.setQueryData(chatKeys.rooms('account'), entries)
  // A new element each time, as a parent drawing again would give
  const tree = (): ReactElement => (
    <QueryClientProvider client={client}>
      <MessageDialogs
        roomId="!room"
        dialog={dialog}
        onClose={onClose}
        onDone={onDone}
        onFailed={onFailed}
      />
    </QueryClientProvider>
  )
  const { rerender } = renderWithTheme(tree())
  // The parent drawing the same dialog again, before it takes it away
  return {
    renderAgain: () => {
      rerender(themed(tree()))
    }
  }
}

const aPoll = (question: string): Poll => ({
  question,
  answers: [
    { id: 'a', text: 'Yes' },
    { id: 'b', text: 'No' }
  ],
  maxSelections: 1,
  isDisclosed: true,
  isAnonymous: false,
  endedAt: null,
  votes: {},
  voters: {},
  totalVotes: 0,
  ownAnswerIds: [],
  canVote: true,
  canEnd: true,
  canEdit: true
})

const dialogNamed = (name: string): HTMLElement =>
  screen.getByRole('dialog', { name })
const closeButton = (): HTMLElement =>
  screen.getByRole('button', { name: 'common.close' })

describe('MessageDialogs, the dialog a message opens', () => {
  it('shows no dialog while none is asked for', () => {
    openDialog(null)

    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('opens the report of the message', () => {
    openDialog({ kind: 'report', message: aMessage({ id: '$m' }) })

    expect(dialogNamed('chat.reportTitle')).not.toBeNull()
  })

  it('opens the forward of the message, which sends that message', async () => {
    const onDone = jest.fn()
    openDialog(
      { kind: 'forward', message: aMessage({ id: '$m' }) },
      { onDone, entries: [lobby] }
    )

    expect(dialogNamed('chat.forwardTitle')).not.toBeNull()
    fireEvent.click(row('Lobby'))
    fireEvent.click(sendButton())

    await waitFor(() => {
      expect(onDone).toHaveBeenCalledWith('chat.forwarded Lobby')
    })
    expect(mockApp.messages.forwardMessage.mock.calls).toEqual([
      ['!room', '$m', '!lobby', 'pointer']
    ])
  })

  it('opens the earlier versions of the message', () => {
    openDialog({ kind: 'versions', message: aMessage({ id: '$m' }) })

    expect(dialogNamed('chat.versionsTitle')).not.toBeNull()
  })

  it('opens the correction of a poll with that poll in it', () => {
    openDialog({
      kind: 'poll',
      message: aMessage({ id: '$poll', poll: aPoll('Lunch?') })
    })

    expect(dialogNamed('poll editor').textContent).toContain(
      '!room $poll Lunch?'
    )
  })

  it('closes the correction of a poll, and passes on its failure', () => {
    const onClose = jest.fn()
    const onDone = jest.fn()
    const onFailed = jest.fn()
    openDialog(
      { kind: 'poll', message: aMessage({ id: '$poll', poll: aPoll('Q') }) },
      { onClose, onDone, onFailed }
    )

    fireEvent.click(screen.getByRole('button', { name: 'fail poll' }))
    expect(onFailed).toHaveBeenCalledWith('poll failed')
    expect(onDone).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'close poll' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('opens nothing to correct for a message without a poll', () => {
    openDialog({ kind: 'poll', message: aMessage({ id: '$m' }) })

    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

const reasonField = (): HTMLElement =>
  screen.getByRole('textbox', { name: 'chat.reportReason' })
const reportButton = (): HTMLElement =>
  screen.getByRole('button', { name: 'chat.report' })

describe('MessageDialogs, reporting a message', () => {
  const report = { kind: 'report', message: aMessage({ id: '$m' }) } as const

  it('says what a report does', () => {
    openDialog(report)

    expect(screen.getByText('chat.reportText')).not.toBeNull()
  })

  it('reports the message with the reason typed, then closes and says so', async () => {
    const onClose = jest.fn()
    const onDone = jest.fn()
    openDialog(report, { onClose, onDone })

    fireEvent.change(reasonField(), { target: { value: 'Spam' } })
    fireEvent.click(reportButton())

    await waitFor(() => {
      expect(onDone).toHaveBeenCalledWith('chat.reported')
    })
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(mockApp.messages.reportMessage.mock.calls).toEqual([
      ['!room', '$m', 'Spam', 'pointer']
    ])
  })

  it('reports with no reason when none is typed', async () => {
    const onDone = jest.fn()
    openDialog(report, { onDone })

    fireEvent.click(reportButton())

    await waitFor(() => {
      expect(onDone).toHaveBeenCalledWith('chat.reported')
    })
    expect(mockApp.messages.reportMessage.mock.calls).toEqual([
      ['!room', '$m', '', 'pointer']
    ])
  })

  it('stays open when the report fails, says so in a notice, and keeps the reason', async () => {
    mockApp.messages.reportMessage.mockResolvedValueOnce({
      ok: false,
      error: 'request_failed'
    })
    const onClose = jest.fn()
    const onDone = jest.fn()
    const onFailed = jest.fn()
    openDialog(report, { onClose, onDone, onFailed })

    fireEvent.change(reasonField(), { target: { value: 'Spam' } })
    fireEvent.click(reportButton())

    await waitFor(() => {
      expect(onFailed).toHaveBeenCalledWith('chat.actionFailed')
    })
    expect(onDone).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
    expect(reasonField()).toHaveProperty('value', 'Spam')
    await waitFor(() => {
      expect(reportButton()).toHaveProperty('disabled', false)
    })
  })

  it('reports again after a failure, then closes and says so', async () => {
    mockApp.messages.reportMessage.mockResolvedValueOnce({
      ok: false,
      error: 'request_failed'
    })
    const onClose = jest.fn()
    const onDone = jest.fn()
    const onFailed = jest.fn()
    openDialog(report, { onClose, onDone, onFailed })

    fireEvent.change(reasonField(), { target: { value: 'Spam' } })
    fireEvent.click(reportButton())
    await waitFor(() => {
      expect(onFailed).toHaveBeenCalledWith('chat.actionFailed')
    })
    expect(onDone).not.toHaveBeenCalled()
    await waitFor(() => {
      expect(reportButton()).toHaveProperty('disabled', false)
    })
    fireEvent.click(reportButton())

    await waitFor(() => {
      expect(onDone).toHaveBeenCalledWith('chat.reported')
    })
    expect(onDone.mock.calls).toEqual([['chat.reported']])
    expect(onFailed.mock.calls).toEqual([['chat.actionFailed']])
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(mockApp.messages.reportMessage.mock.calls).toEqual([
      ['!room', '$m', 'Spam', 'pointer'],
      ['!room', '$m', 'Spam', 'pointer']
    ])
  })

  it('cannot report again while the report is on its way', async () => {
    let answer: (outcome: Outcome) => void = () => undefined
    mockApp.messages.reportMessage.mockReturnValue(
      new Promise<Outcome>(resolve => {
        answer = resolve
      })
    )
    const onDone = jest.fn()
    openDialog(report, { onDone })

    expect(reportButton()).toHaveProperty('disabled', false)
    fireEvent.click(reportButton())

    await waitFor(() => {
      expect(reportButton()).toHaveProperty('disabled', true)
    })
    answer({ ok: true })
    await waitFor(() => {
      expect(onDone).toHaveBeenCalledWith('chat.reported')
    })
  })

  it('closes from its X without reporting', () => {
    const onClose = jest.fn()
    openDialog(report, { onClose })

    fireEvent.click(closeButton())

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(mockApp.messages.reportMessage).not.toHaveBeenCalled()
  })
})

const at = (iso: string): number => new Date(iso).getTime()
const versionRows = (): Promise<HTMLElement[]> =>
  screen.findAllByRole('listitem')

describe('MessageDialogs, the earlier versions of a message', () => {
  const versions = {
    kind: 'versions',
    message: aMessage({ id: '$m' })
  } as const

  it('asks for the versions of that message', async () => {
    openDialog(versions)

    await waitFor(() => {
      expect(mockApp.messages.fetchMessageVersions.mock.calls).toEqual([
        ['!room', '$m', 'pointer']
      ])
    })
  })

  it('lists the versions newest first, the newest marked as current', async () => {
    mockApp.messages.fetchMessageVersions.mockResolvedValue([
      { text: 'First draft', sentAt: at('2026-03-01T09:00:00Z') },
      { text: 'Second draft', sentAt: at('2026-03-01T10:00:00Z') },
      { text: 'Final text', sentAt: at('2026-03-01T13:05:00Z') }
    ])
    openDialog(versions)

    const rows = await versionRows()

    const texts = ['First draft', 'Second draft', 'Final text']
    expect(
      rows.map(row => texts.find(text => row.textContent.includes(text)))
    ).toEqual(['Final text', 'Second draft', 'First draft'])
    expect(rows[0]?.textContent).toMatch(/01:05 PM · chat\.currentVersion$/)
    expect(rows[1]?.textContent).toMatch(/10:00 AM$/)
    expect(rows[2]?.textContent).toMatch(/09:00 AM$/)
  })

  // D632: what the user wrote is shown as written, in its own direction
  it('keeps the line breaks of a version', async () => {
    const text = 'Dear all,\n\nthe meeting is at noon.'
    mockApp.messages.fetchMessageVersions.mockResolvedValue([
      { text, sentAt: at('2026-03-01T09:00:00Z') }
    ])
    openDialog(versions)
    await versionRows()

    const shown = screen.getByText(content =>
      content.includes('the meeting is at noon')
    )
    expect(['pre-wrap', 'pre-line', 'break-spaces']).toContain(
      getComputedStyle(shown).whiteSpace
    )
  })

  it('breaks a link of 300 characters in the dialog instead of scrolling it sideways', async () => {
    const link = `https://example.org/${'a'.repeat(280)}`
    mockApp.messages.fetchMessageVersions.mockResolvedValue([
      { text: link, sentAt: at('2026-03-01T09:00:00Z') }
    ])
    openDialog(versions)
    await versionRows()

    const shown = screen.getByText(link)
    expect(['anywhere', 'break-word']).toContain(
      getComputedStyle(shown).overflowWrap
    )
  })

  it('reads a version in Arabic from right to left', async () => {
    const text = 'مرحبا بالجميع، الاجتماع عند الظهر'
    mockApp.messages.fetchMessageVersions.mockResolvedValue([
      { text, sentAt: at('2026-03-01T09:00:00Z') }
    ])
    openDialog(versions)
    await versionRows()

    expect(isolatesText(text)).toBe(true)
  })

  it('names the day of each version', async () => {
    const today = new Date()
    today.setUTCHours(8, 30, 0, 0)
    mockApp.messages.fetchMessageVersions.mockResolvedValue([
      { text: 'Before', sentAt: today.getTime() - 24 * 60 * 60 * 1000 },
      { text: 'After', sentAt: today.getTime() }
    ])
    openDialog(versions)

    const rows = await versionRows()

    expect(rows[0]?.textContent).toBe(
      'AfterToday 08:30 AM · chat.currentVersion'
    )
    expect(rows[1]?.textContent).toBe('BeforeYesterday 08:30 AM')
  })

  it('shows each time on the clock the user chose', async () => {
    saveDisplayPreferences({ clock: '24h' })
    mockApp.messages.fetchMessageVersions.mockResolvedValue([
      { text: 'Only', sentAt: at('2026-03-01T13:05:00Z') }
    ])
    openDialog(versions)

    const rows = await versionRows()

    expect(rows[0]?.textContent).toMatch(/13:05 · chat\.currentVersion$/)
  })

  it('lists nothing while the versions load', () => {
    mockApp.messages.fetchMessageVersions.mockReturnValue(
      new Promise<readonly MessageVersion[]>(() => undefined)
    )
    openDialog(versions)

    expect(dialogNamed('chat.versionsTitle')).not.toBeNull()
    expect(screen.queryAllByRole('listitem')).toHaveLength(0)
  })

  it('closes and says so in a notice when the history cannot be loaded', async () => {
    mockApp.messages.fetchMessageVersions.mockRejectedValue(
      new Error('request_failed')
    )
    const onClose = jest.fn()
    const onDone = jest.fn()
    const onFailed = jest.fn()
    openDialog(versions, { onClose, onDone, onFailed })

    await waitFor(() => {
      expect(onFailed).toHaveBeenCalledWith('chat.versionsFailed')
    })
    expect(onDone).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('closes and says so in a notice when the message has no version left', async () => {
    mockApp.messages.fetchMessageVersions.mockResolvedValue([])
    const onClose = jest.fn()
    const onDone = jest.fn()
    const onFailed = jest.fn()
    openDialog(versions, { onClose, onDone, onFailed })

    await waitFor(() => {
      expect(onFailed).toHaveBeenCalledWith('chat.versionsFailed')
    })
    expect(onDone).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['cannot be loaded', () => Promise.reject(new Error('request_failed'))],
    ['comes back empty', () => Promise.resolve([])]
  ])(
    'closes and says so only once when the history %s and the dialog is drawn again',
    async (_, fetchVersions: () => Promise<readonly MessageVersion[]>) => {
      mockApp.messages.fetchMessageVersions.mockImplementation(fetchVersions)
      const onClose = jest.fn()
      const onDone = jest.fn()
      const onFailed = jest.fn()
      const { renderAgain } = openDialog(versions, {
        onClose,
        onDone,
        onFailed
      })
      await waitFor(() => {
        expect(onFailed).toHaveBeenCalledWith('chat.versionsFailed')
      })

      renderAgain()
      renderAgain()

      expect(onClose).toHaveBeenCalledTimes(1)
      expect(onFailed).toHaveBeenCalledTimes(1)
      expect(onDone).not.toHaveBeenCalled()
    }
  )

  it('closes from its X', () => {
    const onClose = jest.fn()
    openDialog(versions, { onClose })

    fireEvent.click(closeButton())

    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
