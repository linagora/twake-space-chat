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

export const PAGE = 50
export const SLOW = 30_000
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
export const bubbles = (): number =>
  document.querySelectorAll('[data-message]').length
export const shows = (text: string): boolean =>
  screen.queryByText(text) !== null
export const earlierButton = (): HTMLElement | null =>
  screen.queryByText('chat.older')?.closest('button') ?? null
export const loadEarlier = async (): Promise<void> => {
  fireEvent.click(await screen.findByText('chat.older'))
}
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

export function setUpHeldMessages(): void {
  beforeEach(() => {
    jest
      .spyOn(HTMLElement.prototype, 'scrollHeight', 'get')
      .mockReturnValue(1000)
    jest
      .spyOn(HTMLElement.prototype, 'clientHeight', 'get')
      .mockReturnValue(400)
    savePosition(ROOM, 'bottom')
    document.elementFromPoint = () => null
  })
  afterEach(() => {
    jest.restoreAllMocks()
    savePosition(ROOM, 'bottom')
  })
}
