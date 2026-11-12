/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { CallThreadBand, useCallThread } from './CallThreadBand'

// Characterisation of what moved out of ChatPaneCall unchanged (D105): in a
// call of a channel its chat goes to a thread of its own, the channel a press
// away. The band is nothing outside such a call.

const mockTrack = jest.fn()
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({ app: { tracking: { trackUiAction: mockTrack } } })
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))
jest.mock('./ThreadConversation', () => ({
  ThreadConversation: ({ threadId }: { threadId: string }) => (
    <div data-testid="thread-conversation">{threadId}</div>
  )
}))

const root = (id: string, ageMs = 1000): Record<string, unknown> => ({
  id,
  sentAt: Date.now() - ageMs,
  isCallThreadRoot: true
})
const room = (over: Record<string, unknown> = {}): never =>
  ({
    isDirect: false,
    listedRoom: { isVoice: false },
    mayPost: true,
    messages: [root('$call')],
    ...over
  }) as never

function Harness({
  isInCall = true,
  conversation = room(),
  isFramed = false,
  onLeave = jest.fn()
}: {
  isInCall?: boolean
  conversation?: never
  isFramed?: boolean
  onLeave?: () => void
}): ReactElement {
  const callThread = useCallThread(isInCall, conversation)
  return (
    <CallThreadBand
      roomId="!r:s"
      callThread={callThread}
      isFramed={isFramed}
      onLeave={onLeave}
      onOpenProfile={jest.fn()}
    />
  )
}

beforeEach(() => {
  mockTrack.mockClear()
})

describe('the band of the call thread', () => {
  it('shows the thread of the call, and the way to the channel, in a call of a channel', () => {
    renderWithTheme(<Harness />)

    expect(screen.getByTestId('thread-conversation').textContent).toBe('$call')
    expect(screen.getByTestId('call-thread-toggle').textContent).toBe(
      'call.showChannel'
    )
    expect(screen.getByRole('heading', { name: 'call.thread' })).not.toBeNull()
  })

  it.each([
    ['outside a call', { isInCall: false }],
    ['in a direct room', { conversation: room({ isDirect: true }) }],
    [
      'in a voice room',
      { conversation: room({ listedRoom: { isVoice: true } }) }
    ],
    ['where the user cannot post', { conversation: room({ mayPost: false }) }],
    ['with no root of a call', { conversation: room({ messages: [] }) }],
    [
      'with a root older than the calls it follows',
      { conversation: room({ messages: [root('$old', 13 * 3600 * 1000)] }) }
    ]
  ])('is nothing %s', (_name, props) => {
    renderWithTheme(<Harness {...props} />)

    expect(screen.queryByTestId('call-thread-toggle')).toBeNull()
    expect(screen.queryByTestId('thread-conversation')).toBeNull()
  })

  it('puts the thread away and offers it again, on the press of the toggle', () => {
    renderWithTheme(<Harness />)

    fireEvent.click(screen.getByTestId('call-thread-toggle'))

    expect(screen.queryByTestId('thread-conversation')).toBeNull()
    expect(screen.getByTestId('call-thread-toggle').textContent).toBe(
      'call.showThread'
    )

    fireEvent.click(screen.getByTestId('call-thread-toggle'))

    expect(screen.getByTestId('thread-conversation')).not.toBeNull()
  })

  it('notes where the reader is before it switches, and tracks the press', () => {
    const onLeave = jest.fn()
    renderWithTheme(<Harness onLeave={onLeave} />)

    fireEvent.click(screen.getByTestId('call-thread-toggle'))

    expect(onLeave).toHaveBeenCalledTimes(1)
    expect(mockTrack).toHaveBeenCalledWith({
      name: 'call_channel_shown',
      roomId: '!r:s',
      isShown: true,
      input: 'pointer'
    })
  })

  it('shows the thread again for a new call thread after the channel was chosen', () => {
    const { rerender } = renderWithTheme(<Harness />)
    fireEvent.click(screen.getByTestId('call-thread-toggle'))

    rerender(<Harness conversation={room({ messages: [root('$next')] })} />)

    expect(screen.getByTestId('thread-conversation').textContent).toBe('$next')
  })
})
