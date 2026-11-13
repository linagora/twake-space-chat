/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { CallWindow } from '@/ds/CallWindow/CallWindow'
import { renderWithTheme } from '@/test/renderWithTheme'

import { CallSurface } from './CallSurface'

/*
 * Need of 2026-11-12 (retest in Chromium, D657, D664, D571): in the window the
 * call is detached to, the body lets every click through to the frame of Meet
 * laid over it (`clearBody`), but the bar of Chat (Leave, Detach) is Chat's:
 * it must take the clicks, or Leave is seen and cannot be pressed (the
 * element under its centre was the timeline behind). The frame area keeps
 * letting the clicks through.
 *
 * jsdom has no hit testing (`elementFromPoint`): the effective value of
 * `pointer-events` is read as CSS gives it, from the element up to the
 * first ancestor that sets one.
 */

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

/** What the browser would apply: own value, else the nearest ancestor's. */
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
