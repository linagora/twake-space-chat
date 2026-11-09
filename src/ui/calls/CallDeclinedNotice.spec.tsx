/** @jest-environment jsdom */
import { act, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { CallDeclinedNotice } from './CallDeclinedNotice'

// A direct call the other declined says so (MSC4075), as a toast without
// action: it goes after the one duration of such a toast (D374, D636)

jest.mock('../useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))
let mockDeclined = 0
// A deployment without calls has no call controls
let mockHasCalls = true
jest.mock('../chatAppContext', () => ({
  useChatApp: () => ({
    app: {
      calls: {
        callControls: mockHasCalls
          ? { declinedCalls: () => mockDeclined }
          : null
      }
    },
    accountKey: 'account',
    userId: '@me:localhost'
  })
}))
jest.mock('./useCall', () => ({ useCallUpdates: () => undefined }))
jest.mock('react-router', () => ({ useLocation: () => ({ pathname: '/' }) }))

async function wait(ms: number): Promise<void> {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms)
  })
  await act(async () => {
    await jest.advanceTimersByTimeAsync(0)
  })
}

describe('the toast of a declined call', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    mockHasCalls = true
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('says « Call declined » once the other declined', () => {
    mockDeclined = 1
    renderWithTheme(withToasts(<CallDeclinedNotice />))
    expect(screen.queryByText('call.declinedByOther')).not.toBe(null)
  })

  it('says nothing while no call was declined', () => {
    mockDeclined = 0
    renderWithTheme(withToasts(<CallDeclinedNotice />))
    expect(screen.queryByText('call.declinedByOther')).toBe(null)
  })

  it('says nothing where the app has no calls', () => {
    mockHasCalls = false
    renderWithTheme(withToasts(<CallDeclinedNotice />))
    expect(screen.queryByText('call.declinedByOther')).toBe(null)
  })

  it('goes after the one duration of a toast without action', async () => {
    mockDeclined = 1
    renderWithTheme(withToasts(<CallDeclinedNotice />))
    await wait(3500)
    expect(screen.queryByText('call.declinedByOther')).not.toBe(null)
    await wait(1000)
    expect(screen.queryByText('call.declinedByOther')).toBe(null)
  })
})
