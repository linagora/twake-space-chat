/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { OutgoingAttachment } from './OutgoingAttachment'

// D632: the name of a file going up is cut in its middle, its last 8
// characters kept in view, as in the chip of the message it becomes.
describe('OutgoingAttachment, a file with a long name', () => {
  const LONG = `${'quarterly-report-'.repeat(11)}final-2025.pdf`

  const draw = (): void => {
    renderWithTheme(
      <OutgoingAttachment
        kind="file"
        src={null}
        width={0}
        height={0}
        name={LONG}
        sizeLabel="2.4 MB"
        progress={40}
        isFailed={false}
        labels={{
          sending: 'Sending the file…',
          cancel: 'Cancel',
          failed: 'Not sent.',
          retry: 'Retry',
          discard: 'Discard'
        }}
        onCancel={() => undefined}
        onRetry={() => undefined}
        onDiscard={() => undefined}
      />
    )
  }

  it('keeps the last 8 characters whole and cuts the start under an ellipsis', () => {
    draw()

    const end = screen.getByText('2025.pdf')
    expect(getComputedStyle(end).flexShrink).toBe('0')
    const start = screen.getByText(LONG.slice(0, -8))
    expect(getComputedStyle(start).textOverflow).toBe('ellipsis')
    expect(getComputedStyle(start).overflow).toBe('hidden')
  })

  it('keeps the size in view beside the name', () => {
    draw()

    expect(screen.getByText('2.4 MB')).toBeTruthy()
  })
})
