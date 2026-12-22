/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { LinkPreviewRow } from './LinkPreviewRow'

const HREF = 'https://gitlab.example.org/group/project/-/merge_requests/2'

describe('LinkPreviewRow', () => {
  it('is a link to the page, opened in a new tab, at least 44 px tall', () => {
    renderWithTheme(<LinkPreviewRow href={HREF} title="Fix the build" />)

    const row = screen.getByTestId('link-preview-row')
    expect(row.tagName).toBe('A')
    expect(row.getAttribute('href')).toBe(HREF)
    expect(row.getAttribute('target')).toBe('_blank')
    expect(row.getAttribute('rel')).toBe('noreferrer noopener')
    expect(getComputedStyle(row).minHeight).toBe('44px')
  })

  it('shows the title on one line and the host at the right', () => {
    renderWithTheme(<LinkPreviewRow href={HREF} title="Fix the build" />)

    const title = screen.getByTestId('link-preview-title')
    expect(title.textContent).toBe('Fix the build')
    expect(getComputedStyle(title).whiteSpace).toBe('nowrap')
    expect(getComputedStyle(title).textOverflow).toBe('ellipsis')
    expect(screen.getByText('gitlab.example.org')).not.toBeNull()
  })

  it('names the host when the page has no title', () => {
    renderWithTheme(<LinkPreviewRow href={HREF} title={null} />)

    expect(screen.getByTestId('link-preview-title').textContent).toBe(
      'gitlab.example.org'
    )
  })

  it('shows the first letter of the host when the page has no picture', () => {
    renderWithTheme(
      <LinkPreviewRow href={HREF} title="Fix the build" imageSrc={null} />
    )

    expect(screen.getByTestId('link-preview-row-letter').textContent).toBe('G')
    expect(screen.queryByTestId('link-preview-image')).toBeNull()
  })

  it('shows the uppercase first letter of the host without www.', () => {
    renderWithTheme(
      <LinkPreviewRow href="https://www.example.org/page" title={null} />
    )

    expect(screen.getByTestId('link-preview-row-letter').textContent).toBe('E')
  })

  it('writes the host smaller than the title, so the title keeps the room', () => {
    renderWithTheme(<LinkPreviewRow href={HREF} title="Fix the build" />)

    const size = (el: HTMLElement): number =>
      parseFloat(getComputedStyle(el).fontSize)
    const host = screen.getByText('gitlab.example.org')
    expect(host.className).toContain('MuiTypography-caption')
    expect(size(host)).toBeLessThan(
      size(screen.getByTestId('link-preview-title'))
    )
  })

  it('shows the picture, small and square, instead of the letter', () => {
    renderWithTheme(
      <LinkPreviewRow
        href={HREF}
        title="Fix the build"
        imageSrc="blob:picture"
      />
    )

    const image = screen.getByTestId('link-preview-image')
    expect(image.getAttribute('alt')).toBe('')
    expect(screen.queryByTestId('link-preview-row-letter')).toBeNull()
    const box = getComputedStyle(image.parentElement ?? image)
    expect([box.width, box.height]).toEqual(['24px', '24px'])
  })
})
