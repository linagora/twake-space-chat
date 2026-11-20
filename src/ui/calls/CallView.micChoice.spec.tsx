/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { CallView } from './CallView'

/*
 * Need of 2026-11-16 (screen before the call, decision of the orchestrator):
 * the microphone choice made on that screen reaches the call through `join`
 * (`withMicrophone`), and only through it. Entering the call must not turn
 * the microphone on on its own: a user who chose it off stays muted, and a
 * user who chose it on is not asked twice. Contract for the author: CallView
 * makes no `controls.toggle('microphone', ...)` when it shows (the effect with
 * `claimMicrophoneAsk` goes) and `joinChoice()` of useCall says
 * microphone on, camera off, so the ring and every other way in keep the
 * microphone on. The button of the call still toggles the microphone.
 */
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
