/** @jest-environment jsdom */
// Need of 2026-12-03 (Emil audit, notch): the page is drawn under the notch
// and the home bar (`viewport-fit=cover`, D634). On a phone an open thread
// window is the whole screen (D173): its header, its edges and its composer
// keep clear of the notch, the rounded corners and the home bar, as the side
// pane of ChatShell does (ChatShell.mobilePanel.spec.tsx).
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'
import { DESKTOP, keepsClearOf } from '@/test/touchScreen'

import { FloatingWindow, FloatingWindowStack } from './FloatingWindow'

function renderWindow(): HTMLElement {
  renderWithTheme(
    <FloatingWindowStack>
      <FloatingWindow
        label="Thread"
        header={<button type="button">Close thread</button>}
        isMinimized={false}
        data-testid="thread-window"
      >
        <p>Replies</p>
      </FloatingWindow>
    </FloatingWindowStack>
  )
  return screen.getByTestId('thread-window')
}

describe('FloatingWindow on a phone, the notch', () => {
  it.each(['top', 'left', 'right'] as const)(
    'keeps clear of the %s inset of the screen',
    side => {
      expect(keepsClearOf(renderWindow(), side)).toBe(true)
    }
  )

  // The only window is the thread of ThreadPanel, whose composer already
  // adds the bottom inset below its field: twice would double the gap
  it('leaves the bottom inset to the composer: it adds none of its own', () => {
    expect(keepsClearOf(renderWindow(), 'bottom')).toBe(false)
  })

  it('asks for no inset where it is a window, not the screen', () => {
    const window = renderWindow()

    expect(
      (['top', 'bottom', 'left', 'right'] as const).some(side =>
        keepsClearOf(window, side, DESKTOP)
      )
    ).toBe(false)
  })
})
