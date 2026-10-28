import { pinnedLink, pinsOfThread } from './pinnedLink'

describe('pinnedLink', () => {
  it('opens the window of its thread at a pinned reply, the room at a message', () => {
    expect(pinnedLink({ id: '$reply', threadId: '$root' } as never)).toEqual({
      thread: '$root',
      event: '$reply'
    })
    expect(pinnedLink({ id: '$message' } as never)).toEqual({
      event: '$message'
    })
  })
})

describe('pinsOfThread', () => {
  it('keeps the replies and the root of the thread only', () => {
    const pins = [
      { id: '$reply', threadId: '$root' },
      { id: '$other', threadId: '$elsewhere' },
      { id: '$root' },
      { id: '$plain' }
    ] as never[]
    expect(pinsOfThread(pins, '$root').map(pin => pin.id)).toEqual([
      '$reply',
      '$root'
    ])
  })
})
