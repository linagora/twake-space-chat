/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { CallWindow } from '@/ds/CallWindow/CallWindow'
import { renderWithTheme } from '@/test/renderWithTheme'

import { CallSurface } from './CallSurface'

jest.mock('@/app/twakeSpace', () => ({ claimPage: () => undefined }))
jest.mock('../useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))
jest.mock('../lazyPanels', () => ({
  CallView: () => <div data-testid="call-view" />
}))
jest.mock('../chatAppContext', () => ({
  useChatApp: () => ({
    accountKey: 'a',
    app: {
      calls: {
        callControls: {
          leave: jest.fn(() => Promise.resolve()),
          subscribe: () => () => undefined,
          subscribeMembers: () => () => undefined,
          frameState: () => 'in',
          frameRoomId: () => 'r',
          currentRoomId: () => 'r'
        }
      }
    }
  })
}))

function effectivePointerEvents(element: HTMLElement): string {
  for (
    let current: HTMLElement | null = element;
    current;
    current = current.parentElement
  ) {
    const value = window.getComputedStyle(current).pointerEvents
    if (value && value !== 'inherit') return value
  }
  return 'auto'
}

function renderDetachedFrameCall(clearBody: boolean): void {
  renderWithTheme(
    <CallWindow
      title="General"
      menuLabel="Move and resize"
      menuIcon={<span />}
      actions={[]}
      rect={{ x: 100, y: 100, width: 420, height: 340 }}
      onDrag={jest.fn()}
      onDone={jest.fn()}
      clearBody={clearBody}
    >
      <CallSurface roomId="r" fills="always" layer="window" />
    </CallWindow>
  )
}

describe('the bar of Chat in the window of a call drawn in a frame', () => {
  it('takes the click on Leave', () => {
    renderDetachedFrameCall(true)

    expect(effectivePointerEvents(screen.getByTestId('leave-call'))).toBe(
      'auto'
    )
  })

  it('still lets the clicks of the frame area through to the host', () => {
    renderDetachedFrameCall(true)

    expect(effectivePointerEvents(screen.getByTestId('call-frame-slot'))).toBe(
      'none'
    )
  })

  it('without a frame under it, the window takes every click as before', () => {
    renderDetachedFrameCall(false)

    expect(effectivePointerEvents(screen.getByTestId('leave-call'))).not.toBe(
      'none'
    )
    expect(
      effectivePointerEvents(screen.getByTestId('call-frame-slot'))
    ).not.toBe('none')
  })
})
