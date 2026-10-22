import { findCallThread, shouldMirror } from './call'
import { type Message } from './message'

type Line = Pick<Message, 'id' | 'sentAt' | 'isCallThreadRoot'>

const NOW = 1_800_000_000_000
const MINUTE = 60_000
const root = (id: string, minutesAgo: number): Line => ({
  id,
  sentAt: NOW - minutesAgo * MINUTE,
  isCallThreadRoot: true
})
const message = (id: string, minutesAgo: number): Line => ({
  id,
  sentAt: NOW - minutesAgo * MINUTE
})

describe('findCallThread (D105)', () => {
  it('takes the newest root of the channel', () => {
    expect(
      findCallThread(
        [root('$old', 120), message('$a', 60), root('$new', 5)],
        NOW
      )
    ).toBe('$new')
  })

  it('takes the first of two roots sent at once', () => {
    expect(findCallThread([root('$first', 5), root('$second', 4.8)], NOW)).toBe(
      '$first'
    )
  })

  it('finds none without a root, nor with one of an earlier day', () => {
    expect(findCallThread([message('$a', 1)], NOW)).toBe(null)
    expect(findCallThread([root('$yesterday', 13 * 60)], NOW)).toBe(null)
  })
})

describe('shouldMirror', () => {
  const tile = { isLocal: true, isScreen: false, facingMode: null } as const
  it('mirrors the own selfie camera only', () => {
    expect(shouldMirror(tile)).toBe(true)
    expect(shouldMirror({ ...tile, facingMode: 'user' })).toBe(true)
    expect(shouldMirror({ ...tile, isLocal: false })).toBe(false)
    expect(shouldMirror({ ...tile, isScreen: true })).toBe(false)
    expect(shouldMirror({ ...tile, facingMode: 'environment' })).toBe(false)
  })
})
