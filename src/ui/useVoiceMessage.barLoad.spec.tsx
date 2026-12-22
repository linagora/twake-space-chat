/** @jest-environment jsdom */
import { fireEvent, screen, waitFor } from '@testing-library/react'

import type * as Bar from '@/ds/Composer/RecordingBar'
import { aMessage } from '@/test/builders'
import type * as Mocks from '@/test/chatPaneMocks'
import {
  anInfo,
  channel,
  composerField,
  renderPane,
  setUpChatPaneSpec
} from '@/test/chatPaneSpec'

jest.mock(
  'react-router',
  () => jest.requireActual<typeof Mocks>('@/test/chatPaneMocks').routerMock
)
jest.mock(
  './useI18n',
  () => jest.requireActual<typeof Mocks>('@/test/chatPaneMocks').i18nMock
)

let mockBarFails = false
jest.mock('@/ds/Composer/RecordingBar', () => {
  if (mockBarFails) throw new Error('Loading chunk failed')
  return jest.requireActual<typeof Bar>('@/ds/Composer/RecordingBar')
})

class Recorder {
  static isTypeSupported = (): boolean => true
  mimeType = 'audio/webm'
  stream = { getTracks: (): unknown[] => [] }
  addEventListener = (): void => undefined
  start = (): void => undefined
  stop = (): void => undefined
}

let microphone: jest.Mock

beforeEach(() => {
  mockBarFails = false
  globalThis.reportError = jest.fn()
  microphone = jest.fn(() => Promise.resolve({ getTracks: () => [] }))
  Object.defineProperty(globalThis, 'MediaRecorder', {
    value: Recorder,
    configurable: true
  })
  Object.defineProperty(navigator, 'mediaDevices', {
    value: { getUserMedia: microphone },
    configurable: true
  })
})

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'reportError')
  Reflect.deleteProperty(navigator, 'mediaDevices')
  Reflect.deleteProperty(globalThis, 'MediaRecorder')
})

describe('a voice message whose bar fails to load', () => {
  setUpChatPaneSpec()

  it('opens no microphone, records nothing, says so, and tries again on the next click', async () => {
    mockBarFails = true
    renderPane({ room: channel(), info: anInfo(), messages: [aMessage()] })
    const record = await screen.findByRole('button', { name: 'voice.record' })

    fireEvent.click(record)

    const problem = await screen.findByTestId('composer-problem')
    expect(problem.textContent).not.toBe('')
    expect(['voice.denied', 'voice.noMicrophone']).not.toContain(
      problem.textContent
    )
    expect(microphone).not.toHaveBeenCalled()
    expect(screen.queryByTestId('voice-recorder')).toBeNull()
    expect(composerField()).toBeTruthy()

    mockBarFails = false
    fireEvent.click(record)

    await screen.findByTestId('voice-recorder')
    await waitFor(() => {
      expect(microphone).toHaveBeenCalledTimes(1)
    })
    expect(screen.queryByTestId('composer-problem')).toBeNull()
  })
})
