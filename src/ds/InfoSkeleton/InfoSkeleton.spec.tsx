/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { HERO_AVATAR_SIZE } from '@/ds/heroAvatar'
import { renderWithTheme } from '@/test/renderWithTheme'

import { InfoSkeleton } from './InfoSkeleton'

it('is a labelled status, without a spinner', () => {
  renderWithTheme(<InfoSkeleton label="Loading" />)
  expect(screen.getByRole('status', { name: 'Loading' })).toBeTruthy()
  expect(screen.queryByRole('progressbar')).toBeNull()
})

// Emil audit, 2026-12-03 (layout-shift): the avatar of the shimmer has the
// size of the real one, so the info does not jump when the room comes.
it('draws its avatar at the size of the real one', () => {
  renderWithTheme(<InfoSkeleton label="Loading" />)
  const avatar = screen
    .getByRole('status', { name: 'Loading' })
    .querySelector<HTMLElement>('.MuiSkeleton-circular')

  expect(avatar && getComputedStyle(avatar).width).toBe(
    `${String(HERO_AVATAR_SIZE)}px`
  )
  expect(avatar && getComputedStyle(avatar).height).toBe(
    `${String(HERO_AVATAR_SIZE)}px`
  )
})
