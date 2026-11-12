/** @jest-environment jsdom */
import { describeCallFrameContract } from '@/application/ports/contracts/CallFrame.contract'

import { FakeCallFrame } from './FakeCallFrame'

describe('FakeCallFrame', () => {
  describeCallFrameContract(() => {
    const fake = new FakeCallFrame({ strict: true })
    return Promise.resolve({
      port: fake,
      joined: () => {
        fake.joined()
        return Promise.resolve()
      },
      left: () => {
        fake.left()
        return Promise.resolve()
      },
      fail: code => {
        fake.fail(code)
        return Promise.resolve()
      },
      makeUnreachable: () => {
        fake.openError = 'frame_unavailable'
      },
      closed: () => fake.closeCount,
      makeContainer: () => document.createElement('div'),
      drawnIn: () => fake.drawnIn
    })
  })
})
