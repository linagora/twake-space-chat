/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { RecordingBar } from './RecordingBar'

describe('the bar of a voice message being recorded', () => {
  // Optical size (Clément, 2026-11-16): Send is 20 px here, as in the classic
  // composer, so its ink matches the other icons.
  it('draws Send as a 20 px icon', () => {
    renderWithTheme(
      <RecordingBar
        time="Recording 0:13"
        cancelLabel="Cancel"
        sendLabel="Send"
        sendTooltip="Send the voice message"
        onCancel={() => undefined}
        onSend={() => undefined}
      />
    )

    const send = screen.getByRole('button', { name: 'Send' })
    expect(send.querySelector('svg')?.getAttribute('width')).toBe('20')
  })
})

describe('the bar of a voice message, its band above', () => {
  // Same 8 px top as the composer it replaces, so the field does not jump.
  it('keeps 8 px above, one spacing unit of the theme', () => {
    renderWithTheme(
      <RecordingBar
        time="Recording 0:13"
        cancelLabel="Cancel"
        sendLabel="Send"
        sendTooltip="Send the voice message"
        onCancel={() => undefined}
        onSend={() => undefined}
      />
    )

    expect(
      getComputedStyle(screen.getByTestId('voice-recorder')).paddingTop
    ).toBe('var(--twake-spacing)')
  })
})
