/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { InfoSkeleton } from './InfoSkeleton'

it('is a labelled status, without a spinner', () => {
  renderWithTheme(<InfoSkeleton label="Loading" />)
  expect(screen.getByRole('status', { name: 'Loading' })).toBeTruthy()
  expect(screen.queryByRole('progressbar')).toBeNull()
})
