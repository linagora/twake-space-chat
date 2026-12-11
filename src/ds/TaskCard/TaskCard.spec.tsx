/** @jest-environment jsdom */
// The card of a task of Twake Tasks under a message: its title, its status,
// whether it is done, who it is assigned to, when it is due, and a way to
// open it in Tasks. What it says comes in its props, already in the language
// of the reader (the screen decides the words: TaskCard.spec is about what
// the card draws); the words below are those of the English screen.
import { screen, within } from '@testing-library/react'
import { type ComponentProps } from 'react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { TaskCard } from './TaskCard'

const HREF = 'https://tasks.twake.test/boards/b1?task=CHAT-12'

type Props = ComponentProps<typeof TaskCard>

function renderCard(overrides: Partial<Props> = {}): void {
  renderWithTheme(
    <TaskCard
      href={HREF}
      taskKey="CHAT-12"
      title="Fix the login"
      status="In progress"
      done={false}
      doneLabel="Completed"
      assignees={['Alice Martin', 'Bob Durand']}
      due="Dec 24"
      {...overrides}
    />
  )
}

describe('TaskCard', () => {
  it('shows the title, the key and the status of the task', () => {
    renderCard()

    expect(screen.getByText('Fix the login')).toBeTruthy()
    expect(screen.getByText('CHAT-12')).toBeTruthy()
    expect(screen.getByText('In progress')).toBeTruthy()
  })

  it('names who the task is assigned to, and when it is due', () => {
    renderCard()

    expect(screen.getByText(/Alice Martin/)).toBeTruthy()
    expect(screen.getByText(/Bob Durand/)).toBeTruthy()
    expect(screen.getByText(/Dec 24/)).toBeTruthy()
  })

  it('says that a task is done, and only then', () => {
    renderCard({ done: true })
    expect(screen.getByText('Completed')).toBeTruthy()
  })

  it('does not say a task that is not done is', () => {
    renderCard({ done: false })
    expect(screen.queryByText('Completed')).toBeNull()
  })

  it('shows no assignee and no date a task does not have', () => {
    renderCard({ assignees: [], due: null })

    expect(screen.queryByText(/Alice Martin/)).toBeNull()
    expect(screen.queryByText(/Dec 24/)).toBeNull()
    expect(screen.getByText('Fix the login')).toBeTruthy()
  })

  it('shows a task that is in no column without a status', () => {
    renderCard({ status: null })

    expect(screen.getByText('Fix the login')).toBeTruthy()
    expect(screen.queryByText('In progress')).toBeNull()
  })

  it('opens the task in Tasks, in another tab', () => {
    renderCard()

    const link = screen.getByRole('link', { name: /Fix the login/ })
    expect(link.getAttribute('href')).toBe(HREF)
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toContain('noopener')
  })

  it('has a name that tells a task, its title and its state to a screen reader', () => {
    renderCard({ done: true })

    const link = screen.getByRole('link', { name: /Fix the login/ })
    expect(link.getAttribute('aria-label') ?? link.textContent).toMatch(
      /Fix the login/
    )
    expect(link.getAttribute('aria-label') ?? link.textContent).toMatch(
      /Completed/
    )
  })

  it('is one card, found as such', () => {
    renderCard()

    const card = screen.getByTestId('task-card')
    expect(within(card).getByText('Fix the login')).toBeTruthy()
  })
})
