/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'
import { useState, type ReactElement } from 'react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { QuestionButtons } from './QuestionButtons'

/** The buttons as a caller holds them: they wait once pressed. */
function Answering({
  failure = null,
  onAnswer
}: {
  failure?: { text: string; retryLabel: string; onRetry: () => void } | null
  onAnswer: (answer: 'yes' | 'no') => void
}): ReactElement {
  const [isDisabled, setIsDisabled] = useState(false)
  return (
    <QuestionButtons
      label="Answer the question"
      yesLabel="Yes"
      noLabel="No"
      isDisabled={isDisabled}
      failure={failure}
      onAnswer={answer => {
        setIsDisabled(true)
        onAnswer(answer)
      }}
    />
  )
}

describe('QuestionButtons', () => {
  it('answers from a named group', () => {
    const onAnswer = jest.fn()
    renderWithTheme(<Answering onAnswer={onAnswer} />)

    fireEvent.click(screen.getByRole('button', { name: 'No' }))

    expect(
      screen.getByRole('group', { name: 'Answer the question' })
    ).toBeTruthy()
    expect(onAnswer.mock.calls).toEqual([['no']])
  })

  it('leaves the button pressed focusable while it waits, and takes no second press', () => {
    const onAnswer = jest.fn()
    renderWithTheme(<Answering onAnswer={onAnswer} />)
    const yes = screen.getByRole('button', { name: 'Yes' })

    fireEvent.click(yes)
    fireEvent.click(yes)
    fireEvent.click(screen.getByRole('button', { name: 'No' }))

    // `disabled` would take the focus of the keyboard away from it
    expect(yes.getAttribute('aria-disabled')).toBe('true')
    expect(yes.hasAttribute('disabled')).toBe(false)
    expect(onAnswer.mock.calls).toEqual([['yes']])
  })

  it('says the answer did not go out and offers to send it again', () => {
    const onRetry = jest.fn()
    renderWithTheme(
      <Answering
        failure={{ text: 'Not sent.', retryLabel: 'Retry', onRetry }}
        onAnswer={jest.fn()}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))

    expect(screen.getByRole('alert').textContent).toBe('Not sent.')
    expect(onRetry).toHaveBeenCalledTimes(1)
  })
})
