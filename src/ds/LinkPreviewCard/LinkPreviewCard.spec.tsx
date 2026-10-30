/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { LinkPreviewCard } from './LinkPreviewCard'

describe('LinkPreviewCard', () => {
  it('keeps the picture a small square beside text cut to two lines (Dxxx)', () => {
    renderWithTheme(
      <LinkPreviewCard
        href="https://example.org/twake"
        title="Twake Workplace"
        description="The open source workplace."
        siteName="Example"
        imageSrc="blob:picture"
        hasImage
      />
    )

    const card = screen.getByTestId('link-preview')
    expect(getComputedStyle(card).display).toBe('flex')
    const thumbnail = getComputedStyle(
      screen.getByTestId('link-preview-thumbnail')
    )
    expect([thumbnail.width, thumbnail.height]).toEqual(['56px', '56px'])
    for (const id of ['link-preview-title', 'link-preview-description'])
      expect(
        getComputedStyle(screen.getByTestId(id)).getPropertyValue(
          '-webkit-line-clamp'
        )
      ).toBe('2')
    // The picture says nothing the title does not
    expect(screen.getByTestId('link-preview-image').getAttribute('alt')).toBe(
      ''
    )
  })

  it('shows no picture box for a page without a picture', () => {
    renderWithTheme(
      <LinkPreviewCard
        href="https://example.org/twake"
        title="Twake Workplace"
        description={null}
        siteName={null}
        imageSrc={null}
      />
    )

    expect(screen.queryByTestId('link-preview-thumbnail')).toBeNull()
    expect(screen.getByText('example.org')).not.toBeNull()
  })
})
