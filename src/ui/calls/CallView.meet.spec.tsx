/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen } from '@testing-library/react'

import { type RecordingMode } from '@/domain/call'
import { renderWithTheme } from '@/test/renderWithTheme'

import { CallView } from './CallView'

let mockControls: unknown
jest.mock('../chatAppContext', () => ({
  useChatApp: () => ({
    accountKey: 'a',
    app: { calls: { callControls: mockControls } }
  })
}))
jest.mock('../useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))
jest.mock('../queries', () => ({
  membersQuery: () => ({ queryKey: ['m'], queryFn: () => [] })
}))
jest.mock('../PersonAvatar', () => ({ PersonAvatar: () => null }))

async function showCall(running: RecordingMode | null): Promise<{
  toggleRecording: jest.Mock
  toggleTranscription: jest.Mock
}> {
  const toggleRecording = jest.fn(() => Promise.resolve({ ok: true }))
  const toggleTranscription = jest.fn(() => Promise.resolve({ ok: true }))
  mockControls = {
    currentRoomId: () => 'r',
    subscribe: () => () => undefined,
    toggle: () => Promise.resolve(true),
    isEncrypted: () => false,
    meet: () => ({
      canRecord: true,
      canCaption: false,
      canTranscribe: true,
      canRaiseHand: true,
      isCaptioning: false,
      isRecording: running === 'screen_recording',
      isTranscribing: running === 'transcript'
    }),
    media: {
      tiles: () => [],
      recordingMode: () => running,
      isAudioBlocked: () => false,
      captions: () => []
    },
    toggleRecording,
    toggleTranscription
  }
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <CallView roomId="r" />
    </QueryClientProvider>
  )
  await act(() => Promise.resolve())
  return { toggleRecording, toggleTranscription }
}

describe('the recordings of a call', () => {
  it('keeps the other button in place, inert, during a transcription', async () => {
    const { toggleRecording, toggleTranscription } =
      await showCall('transcript')
    const record = screen.getByTestId('call-record')
    expect(record.getAttribute('aria-disabled')).toBe('true')
    expect(record.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(record)
    expect(toggleRecording).not.toHaveBeenCalled()

    const transcribe = screen.getByTestId('call-transcription')
    expect(transcribe.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(transcribe)
    expect(toggleTranscription).toHaveBeenCalled()
    await act(() => Promise.resolve())
  })

  it('keeps the transcription in place, inert, during a recording', async () => {
    const { toggleTranscription } = await showCall('screen_recording')
    fireEvent.click(screen.getByTestId('call-transcription'))
    expect(toggleTranscription).not.toHaveBeenCalled()
    expect(screen.getByTestId('call-record').getAttribute('aria-pressed')).toBe(
      'true'
    )
  })

  it('says a recording in the banner for both modes', async () => {
    await showCall('transcript')
    expect(screen.getByTestId('call-recording')).not.toBeNull()
  })
})
