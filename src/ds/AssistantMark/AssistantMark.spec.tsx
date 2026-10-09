/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { AssistantMark } from './AssistantMark'

describe('AssistantMark', () => {
  it('is one picture named for screen readers', () => {
    renderWithTheme(<AssistantMark label="Assistant present" data-testid="m" />)

    expect(
      screen.getByRole('img', { name: 'Assistant present' }).dataset.testid
    ).toBe('m')
  })
})
