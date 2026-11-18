import { WorkplaceStack } from '@/adapters/drive/WorkplaceStack'
import { CozyIntentCallFrame } from '@/adapters/meet/CozyIntentCallFrame'

import { pickCallFrame } from './pickCallFrame'

jest.mock('@/adapters/meet/CozyIntentCallFrame', () => ({
  CozyIntentCallFrame: jest.fn()
}))

const workplace = new WorkplaceStack(
  'https://{workplaceFqdn}',
  {
    getIdToken: () => null,
    getEmail: () => null,
    getWorkplaceFqdn: () => null,
    startLoginInPopup: () => Promise.resolve(),
    startLoginSilently: () => Promise.resolve()
  },
  'alice'
)

beforeEach(() => jest.mocked(CozyIntentCallFrame).mockClear())

describe('pickCallFrame', () => {
  it('draws the call with the Cozy intent when Meet and the workplace are there', () => {
    const frame = pickCallFrame({ meet: true, workplace })

    expect(frame).toBeInstanceOf(CozyIntentCallFrame)
    expect(CozyIntentCallFrame).toHaveBeenCalledWith(workplace)
  })

  it('offers no frame without a workplace, even with Meet: the call stays native', () => {
    expect(pickCallFrame({ meet: true, workplace: null })).toBeUndefined()
  })

  it('offers no frame without Meet', () => {
    expect(pickCallFrame({ meet: false, workplace })).toBeUndefined()
    expect(CozyIntentCallFrame).not.toHaveBeenCalled()
  })
})
