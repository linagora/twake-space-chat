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

// Need of 2026-12-04: with « All on the left » a file going up stands where
// its message will land: at the start, at the left edge of the content of a
// flat row (row padding 16 + avatar 32 + gap 16 = 64 px), so it never jumps
// sideways once sent.
describe('OutgoingAttachment, the side it stands on', () => {
  const labels = {
    sending: 'Sending the file…',
    cancel: 'Cancel',
    failed: 'Not sent.',
    retry: 'Retry',
    discard: 'Discard'
  }
  const FLAT_CONTENT_EDGE = '64px'

  const draw = (
    kind: 'image' | 'video' | 'file',
    isFailed: boolean,
    isStart?: boolean
  ): HTMLElement => {
    renderWithTheme(
      <OutgoingAttachment
        kind={kind}
        src={kind === 'file' ? null : 'blob:local'}
        width={320}
        height={180}
        name="photo.png"
        sizeLabel="2.4 MB"
        progress={40}
        isFailed={isFailed}
        labels={labels}
        onCancel={() => undefined}
        onRetry={() => undefined}
        onDiscard={() => undefined}
        {...(isStart === undefined ? {} : { isStart })}
      />
    )
    return screen.getByTestId('outgoing-attachment')
  }

  it.each(['image', 'video', 'file'] as const)(
    'stands at the end by default, a %s',
    kind => {
      expect(getComputedStyle(draw(kind, false)).alignItems).toBe('flex-end')
    }
  )

  it.each(['image', 'video', 'file'] as const)(
    'stands at the start, past the avatar column of a flat row, a %s',
    kind => {
      const box = getComputedStyle(draw(kind, false, true))
      expect(box.alignItems).toBe('flex-start')
      expect(box.paddingLeft).toBe(FLAT_CONTENT_EDGE)
    }
  )

  it('keeps its default padding at the end', () => {
    expect(getComputedStyle(draw('image', false)).paddingLeft).toBe('16px')
  })

  it('keeps the retry and discard of a failed one at the start too', () => {
    const box = getComputedStyle(draw('image', true, true))
    expect(box.alignItems).toBe('flex-start')
    expect(box.paddingLeft).toBe(FLAT_CONTENT_EDGE)
    expect(screen.getByTestId('outgoing-retry')).toBeTruthy()
    expect(screen.getByTestId('outgoing-discard')).toBeTruthy()
  })
})
