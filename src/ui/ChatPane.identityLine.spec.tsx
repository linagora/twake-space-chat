/** @jest-environment jsdom */
import { screen, waitFor } from '@testing-library/react'

import { aMessage } from '@/test/builders'
import { routerState } from '@/test/chatPaneMocks'
import type * as Mocks from '@/test/chatPaneMocks'
import {
  PEER,
  BOT,
  ME,
  ROOM_EVENTS,
  channel,
  anInfo,
  opened,
  renderPane,
  setUpChatPaneSpec
} from '@/test/chatPaneSpec'

// react-router ships as ES modules only
jest.mock(
  'react-router',
  () => jest.requireActual<typeof Mocks>('@/test/chatPaneMocks').routerMock
)
jest.mock(
  './useI18n',
  () => jest.requireActual<typeof Mocks>('@/test/chatPaneMocks').i18nMock
)

/*
 * D292: « X has new security keys » sits in the conversation where it
 * appeared, like the other grey lines: what arrives after it is below it.
 */
describe('the identity line of a conversation', () => {
  setUpChatPaneSpec()
  void routerState

  const seed = {
    room: channel(),
    info: anInfo(),
    memberIds: [ME, PEER],
    changedIdentities: [PEER]
  }
  const before = aMessage({
    id: '$before',
    text: 'before the line',
    sentAt: 1000
  })
  const after = aMessage({
    id: '$after',
    text: 'after the line',
    sentAt: Date.now() + 60_000
  })

  const isBelow = (a: HTMLElement, b: HTMLElement): boolean =>
    (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0

  it('draws a message that arrives after the line below it', async () => {
    const pane = renderPane({ ...seed, messages: [before] })
    await opened()
    const line = await screen.findByTestId('identity-line')
    expect(isBelow(await screen.findByText('before the line'), line)).toBe(true)

    await pane.receive([before, after])

    const arrived = await screen.findByText('after the line')
    expect(isBelow(screen.getByTestId('identity-line'), arrived)).toBe(true)
    expect(
      isBelow(
        screen.getByText('before the line'),
        screen.getByTestId('identity-line')
      )
    ).toBe(true)
  })

  it('keeps a message older than the line above it', async () => {
    renderPane({ ...seed, messages: [before] })
    await opened()
    const line = await screen.findByTestId('identity-line')
    expect(isBelow(screen.getByText('before the line'), line)).toBe(true)
    expect(line.textContent).toContain('Peer')
  })

  it('shows the line in a room with no message', async () => {
    renderPane({ ...seed, events: ROOM_EVENTS })
    await opened()
    await waitFor(() => {
      expect(screen.getAllByTestId('identity-line')).toHaveLength(1)
    })
  })

  it('pins the changed person, keeps exactly one line, and leaves the assistant alone', async () => {
    const pane = renderPane({
      ...seed,
      bot: BOT,
      memberIds: [ME, PEER, BOT.userId],
      changedIdentities: [PEER, BOT.userId],
      messages: [before]
    })
    await opened()
    await waitFor(() => {
      expect(pane.encryption.changedIdentities.has(PEER)).toBe(false)
    })
    expect((await screen.findByTestId('identity-line')).textContent).toContain(
      'Peer'
    )
    // The line stays although the query no longer returns the person
    await waitFor(() => {
      expect(screen.getAllByTestId('identity-line')).toHaveLength(1)
    })
    expect(pane.encryption.changedIdentities.has(BOT.userId)).toBe(true)
  })
})
