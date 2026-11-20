import { createHistory, inputDirection, keyDirection } from './fieldHistory'

const snap = (
  text: string,
  at = text.length
): {
  text: string
  selection: [number, number]
} => ({ text, selection: [at, at] })

beforeEach(() => {
  jest.useFakeTimers()
  jest.setSystemTime(1_000_000)
})
afterEach(() => {
  jest.useRealTimers()
})

describe('step limit', () => {
  it('drops the oldest step past 200 and undo ends on the second oldest', () => {
    const h = createHistory('t0')
    for (let i = 1; i <= 200; i += 1) h.push(snap(`t${String(i)}`))
    let last: { text: string } | null = null
    let moves = 0
    for (let m = h.move(-1); m; m = h.move(-1)) {
      last = m
      moves += 1
    }
    expect(moves).toBe(199)
    expect(last?.text).toBe('t1')
  })

  it('keeps all 200 steps without dropping at exactly 200', () => {
    const h = createHistory('t0')
    for (let i = 1; i <= 199; i += 1) h.push(snap(`t${String(i)}`))
    let last: { text: string } | null = null
    for (let m = h.move(-1); m; m = h.move(-1)) last = m
    expect(last?.text).toBe('t0')
  })
})

describe('redo', () => {
  it('is cut by a new push after an undo', () => {
    const h = createHistory('a')
    h.push(snap('ab'))
    h.push(snap('abc'))
    expect(h.move(-1)?.text).toBe('ab')
    h.push(snap('abX'))
    expect(h.move(1)).toBeNull()
    expect(h.move(-1)?.text).toBe('ab')
  })
})

describe('typing grouping', () => {
  it('joins keys typed under 1000 ms into the newest step', () => {
    const h = createHistory('')
    h.push(snap('a'), undefined, true) // index 0 -> new step
    jest.advanceTimersByTime(999)
    h.push(snap('ab'), undefined, true)
    expect(h.move(-1)?.text).toBe('')
    expect(h.move(1)?.text).toBe('ab')
  })

  it('starts a new step at 1000 ms', () => {
    const h = createHistory('')
    h.push(snap('a'), undefined, true)
    jest.advanceTimersByTime(1000)
    h.push(snap('ab'), undefined, true)
    expect(h.move(-1)?.text).toBe('a')
  })

  it('never joins the initial step (index 0)', () => {
    // A clock near 0 makes the initial typing clock (0) look recent
    jest.setSystemTime(500)
    const h = createHistory('x')
    h.push(snap('xa'), undefined, true)
    expect(h.move(-1)?.text).toBe('x')
  })

  it('does not join when the step is not the newest', () => {
    const h = createHistory('')
    h.push(snap('a'), undefined, false)
    h.push(snap('ab'), undefined, false)
    h.move(-1) // at 'a', not newest
    h.push(snap('aX'), undefined, true)
    expect(h.move(-1)?.text).toBe('a')
  })

  it('does not join a key typed right after a move', () => {
    const h = createHistory('')
    h.push(snap('a'), undefined, true)
    jest.advanceTimersByTime(10)
    h.push(snap('ab'), undefined, true)
    h.move(-1)
    h.move(1)
    h.push(snap('abc'), undefined, true)
    expect(h.move(-1)?.text).toBe('ab')
  })

  it('does not join a non-typing change into a typed step', () => {
    const h = createHistory('')
    h.push(snap('a'), undefined, true)
    h.push(snap('a https://x'), undefined, false)
    expect(h.move(-1)?.text).toBe('a')
  })

  it('does not join a typed key after a non-typing push', () => {
    const h = createHistory('')
    h.push(snap('a'), undefined, false)
    h.push(snap('ab'), undefined, true)
    expect(h.move(-1)?.text).toBe('a')
  })
})

describe('push', () => {
  it('ignores the same text', () => {
    const h = createHistory('a')
    h.push(snap('a'))
    expect(h.move(-1)).toBeNull()
    expect(h.move(1)).toBeNull()
  })

  it('stores `before` as the selection an undo gives back', () => {
    const h = createHistory('abc')
    h.push(snap('abcdef'), [1, 2])
    expect(h.move(-1)).toEqual({ text: 'abc', selection: [1, 2] })
  })

  it('keeps the end-of-text selection of the first step without `before`', () => {
    const h = createHistory('abc')
    h.push(snap('abcd'))
    expect(h.move(-1)).toEqual({ text: 'abc', selection: [3, 3] })
  })

  it('does not set `before` on an ignored push', () => {
    const h = createHistory('abc')
    h.push(snap('abc'), [0, 0])
    h.push(snap('abcd'))
    expect(h.move(-1)?.selection).toEqual([3, 3])
  })
})

describe('reset', () => {
  it('leaves a one-step history', () => {
    const h = createHistory('a')
    h.push(snap('ab'))
    h.reset('')
    expect(h.move(-1)).toBeNull()
    expect(h.move(1)).toBeNull()
  })

  it('answers the new text with the caret at its end', () => {
    const h = createHistory('a')
    h.push(snap('ab'))
    h.reset('xyz')
    h.push(snap('xyzw'))
    expect(h.move(-1)).toEqual({ text: 'xyz', selection: [3, 3] })
  })

  it('is a no-op when the text is the current one', () => {
    const h = createHistory('a')
    h.push(snap('ab'))
    h.reset('ab')
    expect(h.move(-1)?.text).toBe('a')
  })

  it('clears the typing clock', () => {
    const h = createHistory('a')
    h.push(snap('ab'), undefined, true)
    h.reset('')
    h.push(snap('c'), undefined, true)
    expect(h.move(-1)?.text).toBe('')
  })
})

describe('move', () => {
  it('answers null at both ends', () => {
    const h = createHistory('a')
    expect(h.move(-1)).toBeNull()
    expect(h.move(1)).toBeNull()
    h.push(snap('ab'))
    expect(h.move(1)).toBeNull()
    h.move(-1)
    expect(h.move(-1)).toBeNull()
  })

  it('keeps its place after a refused move', () => {
    const h = createHistory('a')
    h.push(snap('ab'))
    h.move(-1)
    h.move(-1)
    expect(h.move(1)?.text).toBe('ab')
  })
})

const key = (
  k: string,
  mods: Partial<{
    metaKey: boolean
    ctrlKey: boolean
    altKey: boolean
    shiftKey: boolean
  }> = {}
): Parameters<typeof keyDirection>[0] => ({
  key: k,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...mods
})

describe('keyDirection', () => {
  it.each([
    ['Cmd+Z', key('z', { metaKey: true }), -1],
    ['Ctrl+Z', key('z', { ctrlKey: true }), -1],
    ['uppercase Z', key('Z', { metaKey: true }), -1],
    ['Shift+Cmd+Z', key('z', { metaKey: true, shiftKey: true }), 1],
    ['Shift+Ctrl+Z', key('Z', { ctrlKey: true, shiftKey: true }), 1],
    ['Ctrl+Y', key('y', { ctrlKey: true }), 1],
    ['Ctrl+Y uppercase', key('Y', { ctrlKey: true }), 1],
    ['Alt+Cmd+Z', key('z', { metaKey: true, altKey: true }), 0],
    ['Alt+Ctrl+Z', key('z', { ctrlKey: true, altKey: true }), 0],
    ['Cmd+Y', key('y', { metaKey: true }), 0],
    ['Z alone', key('z'), 0],
    ['Shift+Z alone', key('z', { shiftKey: true }), 0],
    ['Cmd+A', key('a', { metaKey: true }), 0],
    ['Ctrl+A', key('a', { ctrlKey: true }), 0],
    ['Y alone', key('y'), 0]
  ])('%s', (_name, event, expected) => {
    expect(keyDirection(event)).toBe(expected)
  })
})

describe('inputDirection', () => {
  it('maps the undo and redo input types', () => {
    expect(inputDirection('historyUndo')).toBe(-1)
    expect(inputDirection('historyRedo')).toBe(1)
    expect(inputDirection('insertText')).toBe(0)
    expect(inputDirection('')).toBe(0)
  })
})
