/** @jest-environment jsdom */
import { screen, within } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { AssistantPanelAction } from './AssistantPanelAction'

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

describe('the assistant button of the top bar', () => {
  it('draws the assistant icon, not the still Ai square', () => {
    renderWithTheme(
      <AssistantPanelAction
        panel={{ isOpen: false, onToggle: jest.fn(), summarize: null }}
      />
    )

    expect(
      within(screen.getByTestId('header-assistant-panel')).queryByTestId(
        'assistant-icon'
      )
    ).not.toBeNull()
  })
})
