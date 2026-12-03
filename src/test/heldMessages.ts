import { fireEvent, screen } from '@testing-library/react'

import { type Message } from '@/domain/message'
import { type RoomReadState } from '@/domain/readState'
import { savePosition } from '@/ui/scrollMemory'

import { aMessage } from './builders'
import {
  PEER,
  ROOM,
  anInfo,
  channel,
  renderPane,
  type Pane,
  type PaneProps,
  type Seed
} from './chatPaneSpec'

/** One page of the conversation: what a room shows as it opens. */
export const PAGE = 50
// Hundreds of bubbles mount in jsdom while the bug is there
export const SLOW = 30_000
/** `count` messages of Peer, `m0` the oldest, a minute apart. */
export const held = (count: number, from = 0): Message[] =>
  Array.from({ length: count }, (_, offset) => {
    const index = from + offset
    return aMessage({
      id: `$m${String(index)}`,
      senderId: PEER,
      senderName: 'Peer',
      text: `m${String(index)}`,
      sentAt: 10_000_000 + index * 60_000
    })
  })
/** The bubbles the conversation mounted. */
export const bubbles = (): number =>
  document.querySelectorAll('[data-message]').length
export const shows = (text: string): boolean =>
  screen.queryByText(text) !== null
// « Load earlier » by its text: a role query over hundreds of bubbles
// takes minutes in jsdom
export const earlierButton = (): HTMLElement | null =>
  screen.queryByText('chat.older')?.closest('button') ?? null
export const loadEarlier = async (): Promise<void> => {
  fireEvent.click(await screen.findByText('chat.older'))
}
/** The room open on its latest message, every read answered. */
/** The room, read after the sync, nothing unread unless the seed says so. */
export function renderHolding(seed: Seed, props: PaneProps = {}): Pane {
  const lastId = seed.messages?.at(-1)?.id ?? null
  const readStates: readonly RoomReadState[] = [
    {
      roomId: ROOM,
      main: { unreadCount: 0, mentionCount: 0, latestEventId: lastId },
      threads: []
    }
  ]
  return renderPane(
    { room: channel(), info: anInfo(), readStates, ...seed },
    props
  )
}
export async function openHolding(
  seed: Seed,
  props: PaneProps = {}
): Promise<Pane> {
  const pane = renderHolding(seed, props)
  await screen.findByText(seed.messages?.at(-1)?.text ?? '')
  await pane.settled()
  return pane
}

/** The hooks of both halves of the specs of held messages. */
export function setUpHeldMessages(): void {
  // A first page that fills the timeline: no older page loads by itself
  beforeEach(() => {
    jest
      .spyOn(HTMLElement.prototype, 'scrollHeight', 'get')
      .mockReturnValue(1000)
    jest
      .spyOn(HTMLElement.prototype, 'clientHeight', 'get')
      .mockReturnValue(400)
    // Never left: the room opens at its bottom
    savePosition(ROOM, 'bottom')
    // jsdom has no layout: nothing covers the timeline
    document.elementFromPoint = () => null
  })
  afterEach(() => {
    jest.restoreAllMocks()
    savePosition(ROOM, 'bottom')
  })
}
