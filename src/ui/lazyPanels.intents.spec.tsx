/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react'

import { IntentsPage, preloadIntentsPage } from './lazyPanels'

jest.mock('./IntentsPage', () => ({
  IntentsPage: () => <div data-testid="intents-page" />
}))

describe('preloadIntentsPage', () => {
  it('renders IntentsPage with no Suspense fallback once preloaded', async () => {
    preloadIntentsPage()
    await new Promise(resolve => setTimeout(resolve, 0))
    render(<IntentsPage />)
    expect(screen.getByTestId('intents-page')).toBeTruthy()
  })
})
