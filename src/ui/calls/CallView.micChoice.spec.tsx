/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { CallView } from './CallView'

let mockControls: unknown
jest.mock('../chatAppContext', () => ({
  useChatApp: () => ({
    accountKey: 'a',
    app: {
      calls: { callControls: mockControls },
      rooms: { fetchMembers: () => Promise.resolve([]) }
    }
  })
}))
jest.mock('../useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))
jest.mock('../queries', () => ({
  membersQuery: () => ({ queryKey: ['m'], queryFn: () => [] })
}))
jest.mock('../PersonAvatar', () => ({ PersonAvatar: () => null }))

function fakeControls(isMuted: boolean): {
  controls: unknown
  toggle: jest.Mock
} {
  const toggle = jest.fn(() => Promise.resolve(true))
  const self = {
    id: 'me',
    userId: '@me:localhost',
    isLocal: true,
    isScreen: false,
    hasVideo: false,
    isMuted,
    isSpeaking: false,
    hasHandRaised: false,
    facingMode: null
  }
  const controls = {
    currentRoomId: () => 'r',
    subscribe: () => () => undefined,
    toggle,
    isEncrypted: () => false,
    meet: () => null,
    media: {
      tiles: () => [self],
      recordingMode: () => null,
      captions: () => [],
      isAudioBlocked: () => false
    }
  }
  return { controls, toggle }
}

const show = async (): Promise<void> => {
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <CallView roomId="r" />
    </QueryClientProvider>
  )
  await act(() => Promise.resolve())
}

describe('the microphone chosen before the call', () => {
  it('chosen off: entering the call does not turn it on', async () => {
    const fake = fakeControls(true)
    mockControls = fake.controls
    await show()
    expect(fake.toggle).not.toHaveBeenCalled()
    expect(
      screen.getByTestId('call-microphone').getAttribute('aria-pressed')
    ).toBe('false')
  })

  it('chosen on: join opened it, the call does not ask a second time', async () => {
    const fake = fakeControls(false)
    mockControls = fake.controls
    await show()
    expect(fake.toggle).not.toHaveBeenCalled()
    expect(
      screen.getByTestId('call-microphone').getAttribute('aria-pressed')
    ).toBe('true')
  })

  it('the button of the call still turns a muted microphone on', async () => {
    const fake = fakeControls(true)
    mockControls = fake.controls
    await show()
    fake.toggle.mockClear()
    fireEvent.click(screen.getByTestId('call-microphone'))
    expect(fake.toggle).toHaveBeenCalledTimes(1)
    expect(fake.toggle).toHaveBeenCalledWith('microphone', true, 'pointer')
  })
})
