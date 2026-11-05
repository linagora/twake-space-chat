import { MatrixEvent } from 'matrix-js-sdk'

import { readDeclinedRing } from './MatrixCalls'

const decline = (type: string, content: Record<string, unknown>): MatrixEvent =>
  new MatrixEvent({ type, content, sender: '@bob:t', event_id: '$d' })

describe('readDeclinedRing', () => {
  const content = {
    'm.relates_to': { rel_type: 'm.reference', event_id: '$r' }
  }

  it('reads the ring a decline answers, under both names', () => {
    expect(
      readDeclinedRing(decline('org.matrix.msc4310.rtc.decline', content))
    ).toBe('$r')
    expect(readDeclinedRing(decline('m.rtc.decline', content))).toBe('$r')
  })

  it('leaves out other events, and a decline of nothing', () => {
    expect(readDeclinedRing(decline('m.room.message', content))).toBeNull()
    expect(readDeclinedRing(decline('m.rtc.decline', {}))).toBeNull()
  })
})
