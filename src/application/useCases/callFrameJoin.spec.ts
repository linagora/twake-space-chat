import { DEFAULT_CALL_CHOICE } from '@/domain/call'
import { FakeCallFrame } from '@/test/fakes/FakeCallFrame'

import { makeFrameJoin } from './callFrameJoin'

interface Joined {
  frame: FakeCallFrame
  fail: jest.Mock
  frameJoin: ReturnType<typeof makeFrameJoin>
}

const join = (meetUrl: string | undefined, withFrame = true): Joined => {
  const frame = new FakeCallFrame()
  const fail = jest.fn((_roomId: string, error: string) => ({
    ok: false as const,
    error: error as 'frame_failed'
  }))
  const frameJoin = makeFrameJoin({
    calls: {
      fetchFocusUrl: () => Promise.reject(new Error('no server asked')),
      fetchCallServer: () => Promise.reject(new Error('no server asked'))
    },
    getSession: () => null,
    notify: () => undefined,
    fail,
    announceJoin: () => Promise.reject(new Error('not announced')),
    leave: () => Promise.resolve(),
    ...(withFrame ? { frame } : {}),
    ...(meetUrl === undefined ? {} : { meetUrl }),
    timeoutMs: 50
  })
  return { frame, fail, frameJoin }
}

describe('a join in a frame without a place for it', () => {
  it.each([
    ['an empty Meet address', '', true],
    ['no Meet address', undefined, true],
    ['no frame', 'https://meet.test', false]
  ])(
    'with %s: frame_failed, no frame opened',
    async (_name, meetUrl, withFrame) => {
      const { frame, fail, frameJoin } = join(meetUrl, withFrame)

      const result = await frameJoin.join('!team', DEFAULT_CALL_CHOICE, false)

      expect(result).toEqual({ ok: false, error: 'frame_failed' })
      expect(fail).toHaveBeenCalledWith('!team', 'frame_failed')
      expect(frame.opened).toEqual([])
      expect(frameJoin.state()).toBe('none')
    }
  )
})
