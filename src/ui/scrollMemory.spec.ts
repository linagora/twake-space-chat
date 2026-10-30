import {
  chooseOpening,
  savedPosition,
  savePosition,
  type SavedPosition
} from './scrollMemory'

const loaded = (ids: string[]) => (id: string) => ids.includes(id)
const base = {
  focusEventId: null,
  saved: undefined,
  firstUnreadId: null,
  isLoaded: loaded(['a', 'b', 'c'])
}

describe('chooseOpening', () => {
  const left: SavedPosition = { messageId: 'b', offset: 12 }

  it('prefers a link to everything', () => {
    expect(
      chooseOpening({
        ...base,
        focusEventId: 'x',
        saved: left,
        firstUnreadId: 'c'
      })
    ).toEqual({ kind: 'event' })
  })

  it('puts the reader back where they left', () => {
    expect(chooseOpening({ ...base, saved: left, firstUnreadId: 'c' })).toEqual(
      { kind: 'anchor', messageId: 'b', offset: 12 }
    )
  })

  it('opens a room left at the bottom at its first unread', () => {
    expect(
      chooseOpening({ ...base, saved: 'bottom', firstUnreadId: 'c' })
    ).toEqual({ kind: 'unread', messageId: 'c' })
    expect(chooseOpening({ ...base, saved: 'bottom' })).toEqual({
      kind: 'bottom'
    })
  })

  it('opens at the first unread when nothing is saved', () => {
    expect(chooseOpening({ ...base, firstUnreadId: 'c' })).toEqual({
      kind: 'unread',
      messageId: 'c'
    })
  })

  it('skips an anchor that is not loaded', () => {
    expect(
      chooseOpening({ ...base, saved: { messageId: 'zz', offset: 0 } })
    ).toEqual({ kind: 'bottom' })
  })

  it('opens at the bottom otherwise', () => {
    expect(chooseOpening(base)).toEqual({ kind: 'bottom' })
  })
})

describe('saved positions', () => {
  it('remembers the last position of each room', () => {
    savePosition('!r:x', 'bottom')
    savePosition('!r:x', { messageId: 'a', offset: 3 })
    expect(savedPosition('!r:x')).toEqual({ messageId: 'a', offset: 3 })
    expect(savedPosition('!other:x')).toBeUndefined()
  })
})
