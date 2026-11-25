/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'
import { type ReactElement, useRef } from 'react'

import { type Message } from '@/domain/message'
import { Timeline } from '@/ds/Timeline/Timeline'
import { aMessage } from '@/test/builders'
import { renderWithTheme, themed } from '@/test/renderWithTheme'

import { type PlacedMessage } from './scrollMemory'
import { useTimelinePlace } from './useTimelinePlace'

/** The list of a room as ChatPane mounts it: the owner and its Timeline. */
function Room({ messages }: { messages: readonly Message[] }): ReactElement {
  const scroller = useRef<HTMLDivElement>(null)
  const atBottomRef = useRef(true)
  const placeRef = useRef<PlacedMessage | null>(null)
  useTimelinePlace({
    roomId: '!grows:x',
    messages,
    isHidden: false,
    isUnreadKnown: true,
    focusEventId: null,
    firstUnreadId: null,
    scroller,
    atBottomRef,
    placeRef
  })
  return (
    <Timeline label="Messages" scroller={scroller} atBottom={atBottomRef}>
      {messages.map(message => (
        <p key={message.id}>{message.id}</p>
      ))}
    </Timeline>
  )
}

describe('useTimelinePlace', () => {
  // Bug of 2026-11-25 (Clément, ng 0.17.2), measured on the e2e stack: the
  // list pins itself down (848), a message arrives and the owner goes down
  // to it (909), the « New messages » separator and the author's name add
  // 61 px before the one scroll event. The move is the owner's, not the
  // reader's: it goes through the Timeline (moveToBottom), which keeps the
  // reader at the bottom and the unread message on screen
  it('keeps the reader at the bottom when a message arrives and grows before the scroll event of the move down to it', () => {
    let resized = (): void => undefined
    const stub = globalThis.ResizeObserver
    globalThis.ResizeObserver = class {
      constructor(callback: ResizeObserverCallback) {
        resized = () => {
          callback([], this)
        }
      }
      observe = jest.fn()
      unobserve = jest.fn()
      disconnect = jest.fn()
    }
    const first = [aMessage({ id: '$old' })]
    const { rerender } = renderWithTheme(<Room messages={first} />)
    const list = screen.getByRole('log', { name: 'Messages' })
    const size = { scrollHeight: 1511, clientHeight: 663, scrollTop: 0 }
    for (const key of ['scrollHeight', 'clientHeight'] as const) {
      Object.defineProperty(list, key, { get: () => size[key] })
    }
    Object.defineProperty(list, 'scrollTop', {
      get: () => size.scrollTop,
      set: (value: number) => {
        size.scrollTop = Math.max(
          0,
          Math.min(value, size.scrollHeight - size.clientHeight)
        )
      }
    })
    resized()
    expect(size.scrollTop).toBe(848)

    size.scrollHeight = 1572
    rerender(themed(<Room messages={[...first, aMessage({ id: '$new' })]} />))
    expect(size.scrollTop).toBe(909)
    size.scrollHeight = 1633
    fireEvent.scroll(list)

    expect(size.scrollTop).toBe(1633 - 663)
    globalThis.ResizeObserver = stub
  })
})
