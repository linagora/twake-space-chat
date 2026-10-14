/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { AssistantQuestionCard } from './AssistantQuestionCard'

function renderCard(
  overrides: Partial<Parameters<typeof AssistantQuestionCard>[0]> = {}
): { onAnswer: jest.Mock; onOpen: jest.Mock; onClose: jest.Mock } {
  const handlers = {
    onAnswer: jest.fn(),
    onOpen: jest.fn(),
    onClose: jest.fn()
  }
  renderWithTheme(
    <AssistantQuestionCard
      label="Question from your assistant"
      context="Michel · tomorrow 8:00–8:30"
      title="Call with Michel"
      body="Shall I invite him?"
      yesLabel="Yes"
      noLabel="No"
      openLabel="Open"
      closeLabel="Close"
      isDisabled={false}
      {...handlers}
      {...overrides}
    />
  )
  return handlers
}

describe('AssistantQuestionCard', () => {
  it('is a region with its context, title and text', () => {
    renderCard()

    const region = screen.getByRole('region', {
      name: 'Question from your assistant'
    })
    expect(region.getAttribute('aria-live')).toBe('polite')
    expect(region.textContent).toContain('Michel · tomorrow 8:00–8:30')
    expect(region.textContent).toContain('Call with Michel')
    expect(region.textContent).toContain('Shall I invite him?')
  })

  it('answers, opens and closes', () => {
    const { onAnswer, onOpen, onClose } = renderCard()

    fireEvent.click(screen.getByRole('button', { name: 'Yes' }))
    fireEvent.click(screen.getByRole('button', { name: 'No' }))
    fireEvent.click(screen.getByRole('button', { name: 'Open' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))

    expect(onAnswer.mock.calls).toEqual([['yes'], ['no']])
    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('takes no second answer while one is on its way', () => {
    const { onAnswer } = renderCard({ isDisabled: true })

    fireEvent.click(screen.getByRole('button', { name: 'Yes' }))

    expect(onAnswer).not.toHaveBeenCalled()
  })

  it('leaves the text out when it is hidden', () => {
    renderCard({ body: undefined })

    expect(screen.queryByTestId('question-body')).toBeNull()
  })
})
