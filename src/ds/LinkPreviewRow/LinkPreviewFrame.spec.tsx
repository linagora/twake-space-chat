/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { LinkPreviewFrame } from './LinkPreviewFrame'
import { LinkPreviewRow } from './LinkPreviewRow'

describe('LinkPreviewFrame', () => {
  it('holds its children in one frame that is no link itself', () => {
    renderWithTheme(
      <LinkPreviewFrame>
        <LinkPreviewRow href="https://a.org/1" title="One" />
        <LinkPreviewRow href="https://b.org/2" title="Two" />
      </LinkPreviewFrame>
    )

    const frame = screen.getByTestId('link-preview-frame')
    expect(frame.tagName).not.toBe('A')
    expect(frame.querySelectorAll('a a')).toHaveLength(0)
    expect(
      frame.querySelectorAll('[data-testid="link-preview-row"]')
    ).toHaveLength(2)
  })
})
