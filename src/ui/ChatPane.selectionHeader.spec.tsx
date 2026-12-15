/** @jest-environment jsdom */
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import { type Message } from '@/domain/message'
import { type Poll } from '@/domain/poll'
import { aMessage, aRoom } from '@/test/builders'
import type * as Mocks from '@/test/chatPaneMocks'
import {
  DESKTOP,
  ROOM,
  anInfo,
  atWidth,
  channel,
  renderPane,
  setUpChatPaneSpec,
  type Pane,
  type Seed
} from '@/test/chatPaneSpec'
import { hoverOn } from '@/test/engageMessage'

/*
 * Ticking messages (message menu « Select ») puts the selection in the
 * header of the room, in place of the room (product owner, option A of the
 * mockup, 2026-12-15): the cross and the count on the left, the actions in
 * the glass pill on the right. No grey band above the timeline any more: it
 * was covered by the floating header. The thread window keeps its band.
 */

jest.mock(
  'react-router',
  () => jest.requireActual<typeof Mocks>('@/test/chatPaneMocks').routerMock
)
jest.mock(
  './useI18n',
  () => jest.requireActual<typeof Mocks>('@/test/chatPaneMocks').i18nMock
)

const one = aMessage({ id: '$one', text: 'first words' })
const two = aMessage({ id: '$two', text: 'second words', isOwn: true })

/** Opens the room and starts the mode from the menu of the nth message. */
async function startSelecting(
  index = 0,
  messages: readonly Message[] = [one, two],
  seed: Partial<Seed> = {}
): Promise<Pane> {
  atWidth(DESKTOP)
  const pane = renderPane({
    room: channel(),
    info: anInfo(),
    messages,
    hasCalls: true,
    ...seed
  })
  await screen.findAllByTestId('message')
  const row = await rowAt(index)
  hoverOn(row)
  fireEvent.click(within(row).getByTestId('message-more'))
  fireEvent.click(await screen.findByTestId('message-select'))
  await screen.findByTestId('message-selection-count')
  return pane
}

const aPoll: Poll = {
  question: 'lunch?',
  answers: [{ id: 'a', text: 'Yes' }],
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
}

/** The nth message row. */
async function rowAt(index: number): Promise<HTMLElement> {
  const row = (await screen.findAllByTestId('message'))[index]
  if (!row) throw new Error(`no message row ${String(index)}`)
  return row
}

const header = (): HTMLElement => screen.getByTestId('pane-header')

describe('ChatPane, the selection of messages is shown in the header', () => {
  setUpChatPaneSpec()

  it('takes the place of the room in the header: no title, no room actions', async () => {
    await startSelecting()

    const inHeader = within(header())
    expect(inHeader.queryByText('General')).toBeNull()
    expect(inHeader.queryByTestId('pane-title-button')).toBeNull()
    expect(inHeader.queryByTestId('pane-subtitle')).toBeNull()
    expect(inHeader.queryByTestId('start-call')).toBeNull()
    expect(inHeader.queryByTestId('header-search')).toBeNull()
    expect(inHeader.queryByTestId('header-more')).toBeNull()
  })

  it('shows the cross and the count in the header', async () => {
    await startSelecting()

    const inHeader = within(header())
    expect(inHeader.getByRole('button', { name: 'common.close' })).toBe(
      inHeader.getByTestId('bulk-cancel')
    )
    const count = inHeader.getByRole('status')
    expect(count).toBe(inHeader.getByTestId('message-selection-count'))
    expect(count.textContent).toBe('chat.selectedMessages {"smart_count":1}')
  })

  it('counts every ticked message', async () => {
    await startSelecting()

    fireEvent.click(await rowAt(1))

    expect(screen.getByTestId('message-selection-count').textContent).toBe(
      'chat.selectedMessages {"smart_count":2}'
    )
  })

  it('groups the actions in the glass pill of the header', async () => {
    await startSelecting()

    const pill = within(header()).getByTestId('header-actions')
    for (const id of ['bulk-forward', 'bulk-copy', 'bulk-delete']) {
      expect(within(pill).getByTestId(id)).toBeTruthy()
    }
    // No file ticked: no Download
    expect(within(pill).queryByTestId('bulk-download')).toBeNull()
  })

  it('stays a toolbar named for assistive technology, inside the header', async () => {
    await startSelecting()

    const toolbar = within(header()).getByRole('toolbar', {
      name: 'chat.selectionActions'
    })
    expect(toolbar.getAttribute('data-testid')).toBe('message-selection-bar')
    expect(toolbar.contains(screen.getByTestId('bulk-cancel'))).toBe(true)
    expect(toolbar.contains(screen.getByTestId('bulk-copy'))).toBe(true)
  })

  it('has no second layer: one bar, not above the timeline', async () => {
    await startSelecting()

    const bars = screen.getAllByTestId('message-selection-bar')
    expect(bars).toHaveLength(1)
    expect(header().contains(bars[0] ?? null)).toBe(true)
    expect(
      within(screen.getByTestId('timeline')).queryByTestId(
        'message-selection-bar'
      )
    ).toBeNull()
  })

  it('brings the room back in the header with the cross', async () => {
    await startSelecting()

    expect(within(header()).queryByText('General')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'common.close' }))

    await waitFor(() => {
      expect(screen.queryByTestId('message-selection-bar')).toBeNull()
    })
    expect(within(header()).getByText('General')).toBeTruthy()
    expect(within(header()).getByTestId('header-more')).toBeTruthy()
  })

  it('brings the room back in the header with Escape', async () => {
    await startSelecting()

    expect(within(header()).queryByText('General')).toBeNull()
    fireEvent.keyDown(window, { key: 'Escape' })

    await waitFor(() => {
      expect(screen.queryByTestId('message-selection-bar')).toBeNull()
    })
    expect(within(header()).getByText('General')).toBeTruthy()
  })

  it('copies the ticked messages from the header, then leaves the mode', async () => {
    const writeText = jest.fn<Promise<void>, [string]>().mockResolvedValue()
    Object.assign(navigator, { clipboard: { writeText } })
    await startSelecting()

    fireEvent.click(within(header()).getByTestId('bulk-copy'))

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1)
    })
    expect(writeText.mock.calls[0]?.[0]).toContain('first words')
    await waitFor(() => {
      expect(screen.queryByTestId('message-selection-bar')).toBeNull()
    })
  })

  it('asks for a confirmation before deleting from the header', async () => {
    // Own message: the room grants no redaction of others'
    await startSelecting(1)

    fireEvent.click(within(header()).getByTestId('bulk-delete'))

    expect(await screen.findByTestId('delete-messages-confirm')).toBeTruthy()
    expect(screen.getByTestId('message-selection-bar')).toBeTruthy()
  })

  it('does not delete a message of someone else without the right to', async () => {
    await startSelecting()

    expect(
      within(header()).getByTestId('bulk-delete').hasAttribute('disabled')
    ).toBe(true)
  })

  it('offers Download in the header when a ticked message has a file', async () => {
    const file = aMessage({
      id: '$file',
      text: '',
      attachment: {
        kind: 'file',
        name: 'agenda.pdf',
        mimeType: 'application/pdf',
        size: 10,
        isEncrypted: false,
        dimensions: null,
        duration: null
      }
    })
    await startSelecting(0, [file, two])

    expect(within(header()).getByTestId('bulk-download')).toBeTruthy()
  })

  it('offers Pin in the header when the room allows changing pins', async () => {
    await startSelecting()

    expect(await within(header()).findByTestId('bulk-pin')).toBeTruthy()
  })

  it('does not forward a poll', async () => {
    atWidth(DESKTOP)
    renderPane({
      room: channel(),
      info: anInfo(),
      messages: [
        aMessage({
          id: '$poll',
          text: 'lunch?',
          poll: aPoll
        })
      ]
    })
    await screen.findByText('lunch?')
    const row = await screen.findByTestId('message')
    hoverOn(row)
    fireEvent.click(within(row).getByTestId('message-more'))
    fireEvent.click(await screen.findByTestId('message-select'))

    expect(
      within(header()).getByTestId('bulk-forward').hasAttribute('disabled')
    ).toBe(true)
  })
})

const pdf = (
  id: string,
  name: string,
  overrides: Partial<Message> = {}
): Message =>
  aMessage({
    id,
    text: '',
    attachment: {
      kind: 'file',
      name,
      mimeType: 'application/pdf',
      size: 10,
      isEncrypted: false,
      dimensions: null,
      duration: null
    },
    ...overrides
  })

const leftTheMode = (): Promise<void> =>
  waitFor(() => {
    expect(screen.queryByTestId('message-selection-bar')).toBeNull()
  })

describe('ChatPane, the actions of the selection in the header', () => {
  setUpChatPaneSpec()

  describe('Download', () => {
    it('saves each ticked file, tracks the count of files, then leaves the mode', async () => {
      const saved: string[] = []
      URL.createObjectURL = () => 'blob:file'
      URL.revokeObjectURL = () => undefined
      jest
        .spyOn(HTMLAnchorElement.prototype, 'click')
        .mockImplementation(function (this: HTMLAnchorElement) {
          saved.push(this.download)
        })
      const a = pdf('$a', 'agenda.pdf')
      const b = pdf('$b', 'budget.pdf')
      const { repository, analytics } = await startSelecting(0, [a, b, one])
      for (const id of ['$a', '$b']) {
        repository.attachmentContents.set(id, new Uint8Array([1, 2]))
      }
      fireEvent.click(await rowAt(1))
      // A message without a file is ticked too: not downloaded, not counted
      fireEvent.click(await rowAt(2))

      fireEvent.click(within(header()).getByTestId('bulk-download'))

      await waitFor(() => {
        expect(saved).toEqual(['agenda.pdf', 'budget.pdf'])
      })
      expect(analytics.events).toContainEqual(
        expect.objectContaining({
          name: 'message_bulk_action',
          action: 'download',
          count: 2
        })
      )
      await leftTheMode()
    })

    it('says "files" when every ticked message is one', async () => {
      await startSelecting(0, [pdf('$a', 'agenda.pdf'), pdf('$b', 'b.pdf')])
      fireEvent.click(await rowAt(1))

      expect(screen.getByTestId('message-selection-count').textContent).toBe(
        'chat.selectedFiles {"smart_count":2}'
      )
    })
  })

  describe('Pin', () => {
    it('pins the ticked messages in one go, then leaves the mode', async () => {
      const { repository } = await startSelecting()
      fireEvent.click(await rowAt(1))

      fireEvent.click(await within(header()).findByTestId('bulk-pin'))

      await waitFor(() => {
        expect(repository.pinnedIds.get(ROOM)).toEqual(['$one', '$two'])
      })
      await leftTheMode()
    })

    it('reads Unpin when every ticked message is pinned, and unpins them', async () => {
      const { repository } = await startSelecting(0, [one, two], {
        pinnedIds: ['$one', '$two']
      })
      fireEvent.click(await rowAt(1))

      const button = await within(header()).findByRole('button', {
        name: 'chat.unpin'
      })
      expect(button).toBe(within(header()).getByTestId('bulk-pin'))
      fireEvent.click(button)

      await waitFor(() => {
        expect(repository.pinnedIds.get(ROOM)).toEqual([])
      })
      await leftTheMode()
    })

    it('reads Pin when only some of the ticked messages are pinned', async () => {
      await startSelecting(0, [one, two], { pinnedIds: ['$one'] })
      fireEvent.click(await rowAt(1))

      expect(
        await within(header()).findByRole('button', { name: 'chat.pin' })
      ).toBeTruthy()
    })

    it('says so when the messages could not be pinned', async () => {
      const { repository } = await startSelecting()
      await within(header()).findByTestId('bulk-pin')
      repository.failSendingWith('request_failed')

      fireEvent.click(within(header()).getByTestId('bulk-pin'))

      expect((await screen.findByRole('alert')).textContent).toMatch(
        /^chat\.actionFailed/
      )
      await leftTheMode()
    })

    it('offers no Pin when the user may not change the pins', async () => {
      atWidth(DESKTOP)
      const pane = renderPane({
        room: channel(),
        info: anInfo(),
        messages: [one]
      })
      pane.repository.canChangePins = false
      await screen.findAllByTestId('message')
      const row = await rowAt(0)
      hoverOn(row)
      fireEvent.click(within(row).getByTestId('message-more'))
      fireEvent.click(await screen.findByTestId('message-select'))
      await screen.findByTestId('message-selection-count')
      await pane.settled(false)

      expect(within(header()).queryByTestId('bulk-pin')).toBeNull()
    })
  })

  describe('Delete', () => {
    it('deletes the own messages ticked once confirmed, then leaves the mode', async () => {
      const mine = aMessage({ id: '$mine', text: 'mine', isOwn: true })
      const { repository, analytics } = await startSelecting(1, [
        one,
        two,
        mine
      ])
      fireEvent.click(await rowAt(2))
      // One of someone else, ticked too: the user may not delete it
      fireEvent.click(await rowAt(0))

      fireEvent.click(within(header()).getByTestId('bulk-delete'))
      const dialog = await screen.findByTestId('delete-messages-confirm')
      expect(repository.redactions).toEqual([])
      fireEvent.click(within(dialog).getByTestId('confirm'))

      await waitFor(() => {
        expect(repository.redactions.map(r => r.eventId).sort()).toEqual([
          '$mine',
          '$two'
        ])
      })
      expect(analytics.events).toContainEqual(
        expect.objectContaining({
          name: 'message_bulk_action',
          action: 'delete',
          count: 2
        })
      )
      await leftTheMode()
    })

    it('says so when a message could not be deleted', async () => {
      const { repository } = await startSelecting(1)
      repository.failRedactingWith('request_failed')

      fireEvent.click(within(header()).getByTestId('bulk-delete'))
      const dialog = await screen.findByTestId('delete-messages-confirm')
      fireEvent.click(within(dialog).getByTestId('confirm'))

      expect((await screen.findByRole('alert')).textContent).toMatch(
        /^chat\.actionFailed/
      )
      await leftTheMode()
    })

    it('keeps the mode and deletes nothing when the confirmation is closed', async () => {
      const { repository } = await startSelecting(1)

      fireEvent.click(within(header()).getByTestId('bulk-delete'))
      const dialog = await screen.findByTestId('delete-messages-confirm')
      fireEvent.click(
        within(dialog).getByRole('button', { name: 'common.close' })
      )

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull()
      })
      expect(repository.redactions).toEqual([])
      expect(screen.getByTestId('message-selection-bar')).toBeTruthy()
    })

    it('does not leave the mode with Escape while the confirmation is open', async () => {
      await startSelecting(1)
      fireEvent.click(within(header()).getByTestId('bulk-delete'))
      await screen.findByTestId('delete-messages-confirm')

      fireEvent.keyDown(window, { key: 'Escape' })

      expect(screen.getByTestId('message-selection-bar')).toBeTruthy()
    })
  })

  describe('Copy', () => {
    it('copies the name of a file sent without words: author and time, then the name', async () => {
      const writeText = jest.fn<Promise<void>, [string]>().mockResolvedValue()
      Object.assign(navigator, { clipboard: { writeText } })
      await startSelecting(0, [
        pdf('$a', 'agenda.pdf', { senderName: 'Alice' })
      ])

      fireEvent.click(within(header()).getByTestId('bulk-copy'))

      await waitFor(() => {
        expect(writeText).toHaveBeenCalledTimes(1)
      })
      const [line, name] = (writeText.mock.calls[0]?.[0] ?? '').split('\n')
      expect(line).toMatch(/^Alice, .+/)
      expect(name).toBe('agenda.pdf')
    })

    it('separates the messages with a blank line, in timeline order, and tracks them', async () => {
      const writeText = jest.fn<Promise<void>, [string]>().mockResolvedValue()
      Object.assign(navigator, { clipboard: { writeText } })
      const { analytics } = await startSelecting(1)
      fireEvent.click(await rowAt(0))

      fireEvent.click(within(header()).getByTestId('bulk-copy'))

      await waitFor(() => {
        expect(writeText).toHaveBeenCalledTimes(1)
      })
      const parts = (writeText.mock.calls[0]?.[0] ?? '').split('\n\n')
      expect(parts).toHaveLength(2)
      expect(parts[0]).toContain('first words')
      expect(parts[1]).toContain('second words')
      expect(analytics.events).toContainEqual(
        expect.objectContaining({ action: 'copy', count: 2 })
      )
      expect((await screen.findAllByText('chat.copiedMessages')).length).toBe(1)
    })

    it('says so when the clipboard refuses, and leaves the mode', async () => {
      const writeText = jest
        .fn<Promise<void>, [string]>()
        .mockRejectedValue(new Error('denied'))
      Object.assign(navigator, { clipboard: { writeText } })
      await startSelecting()

      fireEvent.click(within(header()).getByTestId('bulk-copy'))

      expect(await screen.findByText('chat.copyRefused')).toBeTruthy()
      await leftTheMode()
    })
  })

  describe('Forward', () => {
    it('forwards the ticked messages to the chosen room, says so, then leaves the mode', async () => {
      const { repository, analytics } = await startSelecting(0, [one, two], {
        otherRooms: [aRoom({ id: '!other:test', name: 'Other' })]
      })
      fireEvent.click(await rowAt(1))

      fireEvent.click(within(header()).getByTestId('bulk-forward'))
      const dialog = await screen.findByTestId('forward-dialog')
      fireEvent.click(await within(dialog).findByTestId('forward-room'))
      fireEvent.click(within(dialog).getByTestId('forward-send'))

      await waitFor(() => {
        expect(repository.forwards).toEqual([
          { fromRoomId: ROOM, messageId: '$one', toRoomId: '!other:test' },
          { fromRoomId: ROOM, messageId: '$two', toRoomId: '!other:test' }
        ])
      })
      expect(await screen.findByText(/^chat\.forwarded .*Other/)).toBeTruthy()
      expect(analytics.events).toContainEqual(
        expect.objectContaining({ action: 'forward', count: 2 })
      )
      await leftTheMode()
    })

    it('says so and leaves the mode when the forward failed', async () => {
      const { repository } = await startSelecting(0, [one, two], {
        otherRooms: [aRoom({ id: '!other:test', name: 'Other' })]
      })

      fireEvent.click(within(header()).getByTestId('bulk-forward'))
      const dialog = await screen.findByTestId('forward-dialog')
      fireEvent.click(await within(dialog).findByTestId('forward-room'))
      repository.failSendingWith('request_failed')
      fireEvent.click(within(dialog).getByTestId('forward-send'))

      expect((await screen.findByRole('alert')).textContent).toMatch(
        /^chat\.actionFailed/
      )
      await leftTheMode()
    })
  })
})
