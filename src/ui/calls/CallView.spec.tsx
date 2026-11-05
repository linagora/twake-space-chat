/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { CallView } from './CallView'
import { detachCall } from './callPlacement'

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

function fakeControls(media: object = {}): {
  controls: unknown
  setRoom: (roomId: string | null) => void
  toggle: jest.Mock
} {
  let room: string | null = 'r'
  const listeners = new Set<() => void>()
  const toggle = jest.fn(() => Promise.resolve(true))
  const controls = {
    currentRoomId: () => room,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    toggle,
    isEncrypted: () => false,
    meet: () => null,
    media: {
      tiles: () => [],
      recordingMode: () => null,
      captions: () => [],
      isAudioBlocked: () => false,
      ...media
    }
  }
  return {
    controls,
    toggle,
    setRoom: next => {
      room = next
      listeners.forEach(listener => {
        listener()
      })
    }
  }
}

function show(onDetach?: () => void): () => void {
  const { unmount } = renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <CallView roomId="r" onDetach={onDetach} />
    </QueryClientProvider>
  )
  return unmount
}

const settle = (): Promise<void> => act(() => Promise.resolve())

describe('the view of a call', () => {
  it('offers to turn the sound on only while the browser blocks it', async () => {
    const startAudio = jest.fn(() => Promise.resolve())
    const fake = fakeControls({ isAudioBlocked: () => true, startAudio })
    mockControls = fake.controls
    show()
    await settle()
    fireEvent.click(screen.getByTestId('call-enable-sound'))
    expect(startAudio).toHaveBeenCalledTimes(1)
  })

  it('shows no sound button while the sound plays', async () => {
    mockControls = fakeControls().controls
    show()
    await settle()
    expect(screen.queryByTestId('call-enable-sound')).toBeNull()
  })

  it('asks for the microphone when the call first shows', async () => {
    const fake = fakeControls()
    mockControls = fake.controls
    show()
    await settle()
    expect(fake.toggle).toHaveBeenCalledTimes(1)
    expect(fake.toggle).toHaveBeenCalledWith('microphone', true, 'pointer')
  })

  it('leaves the microphone alone when it moves to its window and back', async () => {
    const fake = fakeControls()
    mockControls = fake.controls
    show()()
    await settle()
    show()()
    show()
    await settle()
    expect(fake.toggle).toHaveBeenCalledTimes(1)
  })

  it('asks again in the next call', async () => {
    const fake = fakeControls()
    mockControls = fake.controls
    const hide = show()
    await settle()
    act(() => {
      fake.setRoom(null)
    })
    hide()
    fake.setRoom('r')
    show()
    await settle()
    expect(fake.toggle).toHaveBeenCalledTimes(2)
  })

  it('takes the focus when the user moved it: its button is gone', async () => {
    mockControls = fakeControls().controls
    detachCall('r')
    show()
    await settle()
    expect(document.activeElement).toBe(screen.getByTestId('call-grid'))
  })

  it('leaves the focus alone when the call moved by itself', async () => {
    mockControls = fakeControls().controls
    show()
    await settle()
    expect(document.activeElement).toBe(document.body)
  })

  it('offers its window only where there is one', async () => {
    mockControls = fakeControls().controls
    const hide = show()
    expect(screen.queryByTestId('call-detach')).toBeNull()
    hide()
    show(() => undefined)
    await settle()
    expect(screen.getByTestId('call-detach')).not.toBeNull()
  })
})
