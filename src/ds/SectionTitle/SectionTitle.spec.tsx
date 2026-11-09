/** @jest-environment jsdom */
// Clément, 2026-11-06: « si on est tag je veux juste @, et passe le badge en
// rouge ». « @ » alone wherever the badge shows.
// Clément, 2026-11-09 (reverses the « all blue » of D615 for alerts): a
// mention targets the user, its « @ » is red wherever the badge shows it, a
// folded section too; a plain count stays blue.
import { screen } from '@testing-library/react'

import { BLUE, ON_RED, RED, drawnPills } from '@/test/badge'
import { renderWithTheme } from '@/test/renderWithTheme'

import { SectionTitle } from './SectionTitle'

const renderFolded = (unread: {
  count: number
  hasMention: boolean
  label: string
}): void => {
  renderWithTheme(
    <SectionTitle
      expander={{ isOpen: false, onToggle: () => undefined }}
      unread={unread}
    >
      Favourites
    </SectionTitle>
  )
}

/** The backgrounds the badge draws, the badge itself included. */
const backgrounds = (badge: HTMLElement): string[] =>
  [badge, ...badge.querySelectorAll('*')]
    .filter(part => part.textContent && part.children.length === 0)
    .map(part => getComputedStyle(part).backgroundColor)

describe('SectionTitle, the unread badge of a folded section', () => {
  it('a mention shows « @ » alone, without the count', () => {
    renderFolded({ count: 3, hasMention: true, label: 'You were mentioned' })

    const badge = screen.getByRole('img', { name: 'You were mentioned' })
    expect(badge.dataset.testid).toBe('section-unread')
    expect(badge.textContent).toBe('@')
  })

  it('a mention is « @ » on red, its text in the contrast colour of red', () => {
    renderFolded({ count: 3, hasMention: true, label: 'You were mentioned' })

    expect(
      drawnPills(screen.getByRole('img', { name: 'You were mentioned' }))
    ).toEqual([{ text: '@', background: RED, color: ON_RED }])
  })

  it('without a mention, shows its count in blue', () => {
    renderFolded({ count: 3, hasMention: false, label: '3 unread messages' })

    const badge = screen.getByRole('img', { name: '3 unread messages' })
    expect(badge.dataset.testid).toBe('section-unread')
    expect(badge.textContent).toBe('3')
    expect(backgrounds(badge)).toEqual([BLUE])
  })
})
