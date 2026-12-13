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
import { type TaskFieldMenu } from './TaskField'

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
      labels={{
        open: 'Open',
        section: 'Section',
        assignees: 'Assignees',
        noSection: 'No section',
        nobody: 'Nobody'
      }}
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

  it('has a link whose name tells the task to a screen reader, and says the state in the card', () => {
    // The card is no longer one link (it holds two buttons, which a link
    // cannot hold): the link names the task, the state is read in the card
    renderCard({ done: true })

    const link = screen.getByRole('link', { name: /Fix the login/ })
    expect(link.getAttribute('aria-label') ?? link.textContent).toMatch(
      /Fix the login/
    )
    expect(
      within(screen.getByTestId('task-card')).getByText('Completed')
    ).toBeTruthy()
  })

  it('is one card, found as such', () => {
    renderCard()

    const card = screen.getByTestId('task-card')
    expect(within(card).getByText('Fix the login')).toBeTruthy()
  })

  describe('the estimate and the due date', () => {
    it('shows both on one line, under the title', () => {
      renderCard({ estimate: '3 days', due: 'Due Dec 24' })

      const line = screen.getByText(/3 days/)
      expect(line.textContent.replace(/\u00a0/g, ' ')).toBe(
        '3 days · Due Dec 24'
      )
      expect(
        within(screen.getByTestId('task-card')).getAllByText(
          /3 days|Due Dec 24/
        )
      ).toHaveLength(1)
    })

    it('can break the line only after the dot', () => {
      renderCard({ estimate: '3 days', due: 'Due Dec 24' })

      const raw = screen.getByText(/3 days/).textContent
      expect(raw.split(' ')).toEqual([
        '3\u00a0days\u00a0·',
        'Due\u00a0Dec\u00a024'
      ])
    })

    it('shows the estimate alone', () => {
      renderCard({ estimate: '3 days', due: null })

      expect(screen.getByText('3 days')).toBeTruthy()
      expect(screen.queryByText(/Due/)).toBeNull()
    })

    it('shows the due date alone', () => {
      renderCard({ estimate: null, due: 'Due Dec 24' })

      expect(screen.getByText('Due Dec 24')).toBeTruthy()
      expect(screen.queryByText(/days?\b/)).toBeNull()
    })

    it('shows neither, and no empty line, when none is known', () => {
      renderCard({ estimate: null, due: null })

      expect(screen.queryByText(/days?\b/)).toBeNull()
      expect(screen.queryByText(/Due/)).toBeNull()
      expect(screen.queryByText('·')).toBeNull()
    })
  })

  describe('the section and the assignees', () => {
    const menu = (title: string): TaskFieldMenu => ({
      title,
      isMultiple: false,
      loadingLabel: 'Loading',
      choices: null,
      onOpen: () => Promise.resolve(),
      onPick: () => undefined
    })

    it('shows both as text, with no button, where no menu is given', () => {
      renderCard()

      expect(screen.getByText('In progress')).toBeTruthy()
      expect(screen.getByText('Alice Martin, Bob Durand')).toBeTruthy()
      expect(screen.queryAllByRole('button')).toEqual([])
    })

    it('shows no section field, and no empty assignee field, with nothing to say and no menu', () => {
      renderCard({ status: null, assignees: [] })

      expect(screen.queryByText('Section')).toBeNull()
      expect(screen.queryByText('Nobody')).toBeNull()
      expect(screen.queryByText('No section')).toBeNull()
    })

    it('makes each field a button only where it has a menu', () => {
      renderCard({ sectionMenu: menu('Section') })

      expect(screen.getByRole('button', { name: /Section/ })).toBeTruthy()
      expect(screen.queryByRole('button', { name: /Assignees/ })).toBeNull()
      expect(screen.getByText(/Alice Martin/)).toBeTruthy()
    })

    it('says « No section » and « Nobody » on the buttons of a task with neither', () => {
      renderCard({
        status: null,
        assignees: [],
        sectionMenu: menu('Section'),
        assigneesMenu: menu('Assignees')
      })

      expect(
        screen.getByRole('button', { name: /Section/ }).textContent
      ).toMatch(/No section/)
      expect(
        screen.getByRole('button', { name: /Assignees/ }).textContent
      ).toMatch(/Nobody/)
    })

    it('shows the words of the card as given, not its own', () => {
      renderCard({
        status: null,
        assignees: [],
        sectionMenu: menu('Rubrique'),
        assigneesMenu: menu('Personnes'),
        labels: {
          open: 'Ouvrir',
          section: 'Rubrique',
          assignees: 'Personnes',
          noSection: 'Aucune rubrique',
          nobody: 'Personne'
        }
      })

      expect(screen.getByText('Aucune rubrique')).toBeTruthy()
      expect(screen.getByText('Personne')).toBeTruthy()
      expect(screen.getByRole('link', { name: 'Ouvrir' })).toBeTruthy()
    })
  })
})
