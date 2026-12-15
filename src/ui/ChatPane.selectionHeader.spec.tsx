/** @jest-environment jsdom */
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import { type Message } from '@/domain/message'
import { type Poll } from '@/domain/poll'
import { aMessage } from '@/test/builders'
import type * as Mocks from '@/test/chatPaneMocks'
import {
  DESKTOP,
  anInfo,
  atWidth,
  channel,
  renderPane,
  setUpChatPaneSpec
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
  messages: readonly Message[] = [one, two]
): Promise<void> {
  atWidth(DESKTOP)
  renderPane({
    room: channel(),
    info: anInfo(),
    messages,
    hasCalls: true
  })
  await screen.findAllByTestId('message')
  const row = await rowAt(index)
  hoverOn(row)
  fireEvent.click(within(row).getByTestId('message-more'))
  fireEvent.click(await screen.findByTestId('message-select'))
  await screen.findByTestId('message-selection-count')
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
