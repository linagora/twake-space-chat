import {
  CALL_WINDOW_SIZES,
  defaultCallWindow,
  fitWindow,
  isCallFloating,
  moveWindow,
  parseCallWindow,
  placeCall,
  placeInCorner,
  resizeWindow,
  setWindowSize
} from './callWindow'

const screen = { width: 1000, height: 800 }
const rect = { x: 100, y: 100, width: 420, height: 340 }

describe('the place of the call window', () => {
  it('starts at the bottom right, above the composer', () => {
    expect(defaultCallWindow(screen)).toEqual({
      x: 1000 - 420 - 16,
      y: 800 - 340 - 88,
      width: 420,
      height: 340
    })
  })

  it('moves freely, up to the very edges of the screen', () => {
    expect(moveWindow(rect, -100, -100, screen)).toMatchObject({ x: 0, y: 0 })
    expect(moveWindow(rect, 480, 360, screen)).toMatchObject({
      x: 580,
      y: 460
    })
    expect(moveWindow(rect, 37, 11, screen)).toMatchObject({ x: 137, y: 111 })
  })

  it('never leaves the screen', () => {
    expect(moveWindow(rect, -5000, 5000, screen)).toMatchObject({
      x: 0,
      y: 460
    })
  })

  it('comes back on screen when the screen shrinks', () => {
    expect(
      fitWindow(
        { x: 900, y: 700, width: 420, height: 340 },
        { width: 500, height: 300 }
      )
    ).toEqual({ x: 80, y: 0, width: 420, height: 300 })
  })

  it('goes to a corner, flush with its edges', () => {
    expect(placeInCorner(rect, 'top-left', screen)).toMatchObject({
      x: 0,
      y: 0
    })
    expect(placeInCorner(rect, 'bottom-right', screen)).toMatchObject({
      x: 580,
      y: 460
    })
    expect(placeInCorner(rect, 'top-right', screen)).toMatchObject({
      x: 580,
      y: 0
    })
    expect(placeInCorner(rect, 'bottom-left', screen)).toMatchObject({
      x: 0,
      y: 460
    })
  })
})

describe('the size of the call window', () => {
  it('grows from its top left, its bottom right staying put', () => {
    expect(resizeWindow(rect, 'nw', -50, -40, screen)).toEqual({
      x: 50,
      y: 60,
      width: 470,
      height: 380
    })
  })

  it('grows from its bottom right, its top left staying put', () => {
    expect(resizeWindow(rect, 'se', 50, 40, screen)).toEqual({
      x: 100,
      y: 100,
      width: 470,
      height: 380
    })
  })

  it('changes one side only from an edge', () => {
    expect(resizeWindow(rect, 'e', 50, 40, screen)).toEqual({
      ...rect,
      width: 470
    })
    expect(resizeWindow(rect, 's', 50, 40, screen)).toEqual({
      ...rect,
      height: 380
    })
  })

  it('stops at the edges of the screen', () => {
    expect(resizeWindow(rect, 'se', 5000, 5000, screen)).toEqual({
      x: 100,
      y: 100,
      width: 900,
      height: 700
    })
    expect(resizeWindow(rect, 'nw', -5000, -5000, screen)).toEqual({
      x: 0,
      y: 0,
      width: 520,
      height: 440
    })
  })

  it('keeps its least size, without moving its other side', () => {
    expect(resizeWindow(rect, 'nw', 5000, 5000, screen)).toEqual({
      x: 200,
      y: 180,
      width: 320,
      height: 260
    })
  })

  it('takes a size of the menu and stays on screen', () => {
    expect(setWindowSize({ ...rect, x: 580, y: 460 }, 'large', screen)).toEqual(
      { x: 360, y: 320, ...CALL_WINDOW_SIZES.large }
    )
  })
})

describe('the stored place of the call window', () => {
  it('reads what was stored', () => {
    expect(parseCallWindow(JSON.stringify(rect))).toEqual(rect)
  })

  it.each(['', 'nope', '{}', '{"x":"1","y":2,"width":3,"height":4}', 'null'])(
    'ignores %j',
    stored => {
      expect(parseCallWindow(stored)).toBeNull()
    }
  )

  it('ignores a value that is no finite number', () => {
    expect(parseCallWindow('{"x":1e999,"y":2,"width":3,"height":4}')).toBeNull()
  })

  it('ignores nothing stored', () => {
    expect(parseCallWindow(null)).toBeNull()
  })
})

describe('where the call shows', () => {
  const inRoom = { detachedRoomId: null, shownRoomId: 'r' }

  it('stays in its room while the user stays there', () => {
    const next = placeCall(inRoom, { shownRoomId: 'r', callRoomId: 'r' })
    expect(next).toEqual(inRoom)
    expect(isCallFloating(next, 'r')).toBe(false)
  })

  it('floats once the user leaves its room', () => {
    const next = placeCall(inRoom, { shownRoomId: 's', callRoomId: 'r' })
    expect(isCallFloating(next, 'r')).toBe(true)
  })

  it('floats when the user leaves for a page without a room', () => {
    const next = placeCall(inRoom, { shownRoomId: null, callRoomId: 'r' })
    expect(isCallFloating(next, 'r')).toBe(true)
  })

  it('keeps floating when the user comes back to its room', () => {
    const left = placeCall(inRoom, { shownRoomId: 's', callRoomId: 'r' })
    const back = placeCall(left, { shownRoomId: 'r', callRoomId: 'r' })
    expect(isCallFloating(back, 'r')).toBe(true)
  })

  it('is big at once when answered from another room', () => {
    const elsewhere = { detachedRoomId: null, shownRoomId: 's' }
    const joined = placeCall(elsewhere, { shownRoomId: 's', callRoomId: 'r' })
    const opened = placeCall(joined, { shownRoomId: 'r', callRoomId: 'r' })
    expect(isCallFloating(opened, 'r')).toBe(false)
  })

  it('forgets the window when the call ends', () => {
    const left = placeCall(inRoom, { shownRoomId: 's', callRoomId: 'r' })
    const ended = placeCall(left, { shownRoomId: 's', callRoomId: null })
    expect(ended.detachedRoomId).toBeNull()
    expect(isCallFloating(ended, null)).toBe(false)
  })

  it('shows big a new call of another room', () => {
    const state = { detachedRoomId: 'r', shownRoomId: 's' }
    const next = placeCall(state, { shownRoomId: 's', callRoomId: 's' })
    expect(isCallFloating(next, 's')).toBe(false)
  })

  it('does nothing twice when run twice', () => {
    const once = placeCall(inRoom, { shownRoomId: 's', callRoomId: 'r' })
    expect(placeCall(once, { shownRoomId: 's', callRoomId: 'r' })).toEqual(once)
  })
})
