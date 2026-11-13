import { readFileSync } from 'fs'
import { join } from 'path'

import { WorkplaceStack } from '@/adapters/drive/WorkplaceStack'
import { CozyIntentCallFrame } from '@/adapters/meet/CozyIntentCallFrame'
import { MeetCallFrame } from '@/adapters/meet/MeetCallFrame'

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
  it('draws the call with the Cozy intent when Meet, the workplace and the flag are there', () => {
    const frame = pickCallFrame({
      meet: true,
      workplace,
      isIntentOn: () => true
    })

    expect(frame).toBeInstanceOf(CozyIntentCallFrame)
    expect(CozyIntentCallFrame).toHaveBeenCalledWith(workplace)
  })

  it('keeps the Meet iframe when the flag is off', () => {
    const frame = pickCallFrame({
      meet: true,
      workplace,
      isIntentOn: () => false
    })

    expect(frame).toBeInstanceOf(MeetCallFrame)
    expect(CozyIntentCallFrame).not.toHaveBeenCalled()
  })

  it('keeps the Meet iframe without a workplace, even with the flag on', () => {
    const frame = pickCallFrame({
      meet: true,
      workplace: null,
      isIntentOn: () => true
    })

    expect(frame).toBeInstanceOf(MeetCallFrame)
  })

  it('keeps the Meet iframe when the storage is blocked', () => {
    const frame = pickCallFrame({
      meet: true,
      workplace,
      isIntentOn: () => {
        throw new DOMException('blocked', 'SecurityError')
      }
    })

    expect(frame).toBeInstanceOf(MeetCallFrame)
  })

  it.each([true, false])('offers no frame without Meet (flag %s)', on => {
    expect(
      pickCallFrame({ meet: false, workplace, isIntentOn: () => on })
    ).toBeUndefined()
  })
})

describe('wireChatApp', () => {
  // wireChatApp needs a whole Matrix session to run: the wiring is read in
  // its source, the flag being the exact value 'true' of the dev key.
  const source = readFileSync(join(__dirname, 'wireChatApp.ts'), 'utf8')

  it('picks the call frame by the dev flag of the local storage', () => {
    expect(source).toContain('pickCallFrame(')
    expect(source).toContain(
      "localStorage.getItem('twake-chat.dev.meetIntent')"
    )
    expect(source).toMatch(/=== 'true'/)
  })
})
