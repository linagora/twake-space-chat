/** @jest-environment jsdom */
// The card of a file shared from Twake Drive under a message: the name, what
// it is and its size, « Twake Drive », a file or a folder icon, and a link
// that opens the share in a new tab. What it says comes in its props, already
// in the language of the reader (the screen decides the words).
import { screen } from '@testing-library/react'
import { type ComponentProps } from 'react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { DriveFileCard } from './DriveFileCard'

const HREF = 'https://alice-drive.twake.test/public?sharecode=FILE#/'

type Props = ComponentProps<typeof DriveFileCard>

function renderCard(overrides: Partial<Props> = {}): void {
  renderWithTheme(
    <DriveFileCard
      href={HREF}
      name="report.zip"
      isFolder={false}
      detail="ZIP · 5.9 MB"
      siteLabel="Twake Drive"
      openLabel="Open in Twake Drive"
      {...overrides}
    />
  )
}

describe('DriveFileCard', () => {
  it('shows the name, the kind and size, and the site', () => {
    renderCard()

    expect(screen.getByText('report.zip')).toBeTruthy()
    expect(screen.getByText('ZIP · 5.9 MB')).toBeTruthy()
    expect(screen.getByText('Twake Drive')).toBeTruthy()
  })

  it('is a link to the share that opens in a new tab, named after the file', () => {
    renderCard()

    const link = screen.getByRole('link', { name: /report\.zip/ })
    expect(link.getAttribute('href')).toBe(HREF)
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toContain('noopener')
    expect(link.getAttribute('rel')).toContain('noreferrer')
  })

  it('draws a file icon for a file, and a folder icon for a folder', () => {
    renderCard()
    expect(screen.getByTestId('drive-file-icon')).toBeTruthy()
    expect(screen.queryByTestId('drive-folder-icon')).toBeNull()
  })

  it('draws a folder icon for a folder, with what the screen says of it', () => {
    renderCard({ isFolder: true, name: 'Photos', detail: 'Folder' })

    expect(screen.getByTestId('drive-folder-icon')).toBeTruthy()
    expect(screen.queryByTestId('drive-file-icon')).toBeNull()
    expect(screen.getByText('Folder')).toBeTruthy()
  })

  it('shows no detail line text for a file whose kind and size are unknown', () => {
    renderCard({ detail: '' })

    expect(screen.getByText('report.zip')).toBeTruthy()
    expect(screen.queryByText('ZIP · 5.9 MB')).toBeNull()
  })

  it('shows a long name without losing the link', () => {
    const name = `${'very-long-name-'.repeat(20)}.pdf`
    renderCard({ name })

    expect(screen.getByRole('link', { name: new RegExp(name) })).toBeTruthy()
  })
})
