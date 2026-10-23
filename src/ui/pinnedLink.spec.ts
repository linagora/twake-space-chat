import { pinnedLink } from './pinnedLink'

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
