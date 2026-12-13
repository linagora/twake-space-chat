/** @jest-environment jsdom */
// The card of a task of Twake Tasks under a message when the reader may not
// edit it (no right, an older Tasks, a subtask that cannot move, no editor),
// and the card as Tasks says it once a change is over or refused: after the
// last change, saved or refused, the card is read again and shows exactly
// what Tasks answers, whole; and the menu while its options load.
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import { type TaskOptions } from '@/application/ports/TaskEditor'
import { type TaskSummary } from '@/application/ports/TaskReader'
import { aMessage } from '@/test/builders'
import { stubMediaBrowser } from '@/test/renderInChatApp'
import {
  type EditableSeed,
  assigneesButton,
  assigneesButtonByRole,
  card,
  cards,
  choose,
  hold,
  linkOf,
  notices,
  openAssignees,
  openSections,
  renderEditable,
  renderMessage,
  sectionButton,
  settle,
  tasksAlsoChanges,
  TASK
} from '@/test/taskCardKit'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))

beforeEach(() => {
  stubMediaBrowser()
})

describe('the card of a task the reader may not edit', () => {
  const readOnly = (): EditableSeed => ({
    tasks: { 'b1/CHAT-12': { ...TASK, canEdit: false, canMove: false } }
  })

  it('shows the same information, with no button', async () => {
    renderMessage(readOnly())

    const shown = await card()
    expect(within(shown).getByText('Fix the login')).toBeTruthy()
    expect(within(shown).getByText('In progress')).toBeTruthy()
    expect(within(shown).getByText(/Alice Martin/)).toBeTruthy()
    expect(within(shown).getByText(/Bob Durand/)).toBeTruthy()
    expect(within(shown).getByText(/3 days/)).toBeTruthy()
    expect(within(shown).getByText(/Dec(ember)? 24/)).toBeTruthy()
    expect(within(shown).queryAllByRole('button')).toEqual([])
    // Still a way to Tasks
    expect(
      within(shown).getByRole('link', { name: /Fix the login/ })
    ).toBeTruthy()
  })

  it('reads no options, ever', async () => {
    const { editor } = renderEditable(readOnly())

    await card()
    await settle()
    expect(editor.optionsAsked).toEqual([])
  })

  it('shows a task of an older Tasks, which tells nothing new, the same way', async () => {
    renderMessage({
      tasks: {
        'b1/CHAT-12': {
          ...TASK,
          id: null,
          sectionId: null,
          estimate: null,
          canEdit: false,
          canMove: false,
          assignees: [
            { displayName: 'Alice Martin', userId: null },
            { displayName: 'Bob Durand', userId: null }
          ]
        }
      }
    })

    const shown = await card()
    expect(within(shown).getByText('Fix the login')).toBeTruthy()
    expect(within(shown).getByText('In progress')).toBeTruthy()
    expect(within(shown).getByText(/Alice Martin/)).toBeTruthy()
    expect(within(shown).queryAllByRole('button')).toEqual([])
    expect(within(shown).queryByText(/estimate|\bdays?\b/i)).toBeNull()
  })

  it('shows no menu button either where this deployment has no editor of Tasks', async () => {
    renderMessage({ editor: null })

    const shown = await card()
    expect(within(shown).getByText('Fix the login')).toBeTruthy()
    expect(within(shown).queryAllByRole('button')).toEqual([])
  })
})

describe('the card of a subtask (editable, not movable)', () => {
  const subtask = (): EditableSeed => ({
    tasks: { 'b1/CHAT-12': { ...TASK, canMove: false } }
  })

  it('offers its assignees as a button and its section as plain text', async () => {
    renderMessage(subtask())

    const shown = await card()
    expect(assigneesButtonByRole(shown).textContent).toMatch(/Alice Martin/)
    expect(within(shown).queryByRole('button', { name: /section/i })).toBeNull()
    expect(within(shown).getByText('In progress')).toBeTruthy()
  })

  it('still changes the assignees of a subtask', async () => {
    const { editor } = renderEditable(subtask())
    const shown = await card()

    await openAssignees(shown)
    choose('menuitemcheckbox', 'Carol Petit')

    await waitFor(() => {
      expect(editor.assigned).toEqual([
        {
          boardId: 'b1',
          taskId: 't-12',
          userIds: ['u-alice', 'u-bob', 'u-carol']
        }
      ])
    })
    expect(editor.moves).toEqual([])
  })
})

describe('the card once the last change is over', () => {
  /** Tasks also reopens it where it was, due a week later. */
  const reopens = (task: TaskSummary): TaskSummary => ({
    ...task,
    status: 'In progress',
    sectionId: 's-progress',
    done: false,
    dueDate: '2026-12-31'
  })

  it('shows exactly what Tasks answers: a recurring task reopened in the section it was in', async () => {
    const { reader, editor } = renderEditable()
    tasksAlsoChanges(editor, reader, reopens)
    const shown = await card()

    await openSections(shown)
    choose('menuitemradio', 'Review')

    await waitFor(() => {
      expect(within(shown).getByText(/Dec(ember)? 31/)).toBeTruthy()
    })
    expect(within(shown).queryByText(/Dec(ember)? 24/)).toBeNull()
    expect(sectionButton(shown).textContent).toMatch(/In progress/)
    expect(sectionButton(shown).textContent).not.toMatch(/Review/)
    expect(within(shown).queryByText('Completed')).toBeNull()
  })

  it('shows a recurring task reopened in another section, with its new date', async () => {
    const { reader, editor } = renderEditable()
    tasksAlsoChanges(editor, reader, task => ({
      ...task,
      status: 'To do',
      sectionId: 's-todo',
      dueDate: '2026-12-31'
    }))
    const shown = await card()

    await openSections(shown)
    choose('menuitemradio', 'Review')

    await waitFor(() => {
      expect(within(shown).getByText(/Dec(ember)? 31/)).toBeTruthy()
    })
    expect(sectionButton(shown).textContent).toMatch(/To do/)
  })

  it('shows a task that Tasks now says done, once moved', async () => {
    const { reader, editor } = renderEditable()
    tasksAlsoChanges(editor, reader, task => ({ ...task, done: true }))
    const shown = await card()

    await openSections(shown)
    choose('menuitemradio', 'Review')

    await waitFor(() => {
      expect(within(shown).getByText('Completed')).toBeTruthy()
    })
  })

  it('shows the assignees Tasks keeps, not the ones that were asked', async () => {
    const { reader, editor } = renderEditable()
    // Bob left the board meanwhile: Tasks keeps Alice and Carol
    tasksAlsoChanges(editor, reader, task => ({
      ...task,
      assignees: task.assignees.filter(who => who.userId !== 'u-bob')
    }))
    const shown = await card()

    await openAssignees(shown)
    choose('menuitemcheckbox', 'Carol Petit')

    await waitFor(() => {
      expect(assigneesButton(shown).textContent).not.toMatch(/Bob Durand/)
    })
    expect(assigneesButton(shown).textContent).toMatch(/Alice Martin/)
    expect(assigneesButton(shown).textContent).toMatch(/Carol Petit/)
  })

  it('shows the whole task as Tasks says it, not only the field that was changed', async () => {
    const { reader, editor } = renderEditable()
    tasksAlsoChanges(editor, reader, task => ({
      ...task,
      title: 'Fix the login page',
      estimate: 5
    }))
    const shown = await card()

    await openSections(shown)
    choose('menuitemradio', 'Review')

    await waitFor(() => {
      expect(within(shown).getByText('Fix the login page')).toBeTruthy()
    })
    expect(within(shown).getByText(/5 days/)).toBeTruthy()
    expect(within(shown).queryByText('Fix the login')).toBeNull()
  })

  it('shows it on every card of the same task', async () => {
    const link = linkOf('b1', 'CHAT-12')
    const { reader, editor } = renderEditable({
      messages: [
        aMessage({ id: '$1', text: `First ${link}` }),
        aMessage({ id: '$2', text: `Again ${link}` })
      ]
    })
    tasksAlsoChanges(editor, reader, task => ({
      ...task,
      dueDate: '2026-12-31'
    }))
    await waitFor(() => {
      expect(cards()).toHaveLength(2)
    })
    const [first, second] = cards() as [HTMLElement, HTMLElement]

    await openSections(first)
    choose('menuitemradio', 'Review')

    await waitFor(() => {
      expect(within(second).getByText(/Dec(ember)? 31/)).toBeTruthy()
    })
  })

  it('reads the task once after several changes, not after each', async () => {
    const { reader, editor } = renderEditable()
    const shown = await card()
    const held = hold(editor, 'setAssignees')
    await openAssignees(shown)
    const before = reader.asked.length

    choose('menuitemcheckbox', 'Carol Petit')
    choose('menuitemcheckbox', 'Bob Durand')
    held.release()
    await settle()

    expect(reader.asked).toHaveLength(before + 1)
  })
})

describe('the card after Tasks refused a change', () => {
  it('reads the task again, and shows what Tasks says, as after a saved change', async () => {
    const { reader, editor } = renderEditable()
    const shown = await card()
    const held = hold(editor, 'moveTask')
    await openSections(shown)
    const before = reader.asked.length

    choose('menuitemradio', 'Review')
    // A colleague moved the task meanwhile
    reader.edit('b1', 't-12', task => ({
      ...task,
      sectionId: 's-todo',
      status: 'To do'
    }))
    held.fail()
    await notices()

    await waitFor(() => {
      expect(sectionButton(shown).textContent).toMatch(/To do/)
    })
    expect(reader.asked).toHaveLength(before + 1)
  })

  it('ends on the value Tasks has after two refusals in a row, not on the first choice refused', async () => {
    const { editor } = renderEditable()
    const shown = await card()
    const first = hold(editor, 'moveTask')

    await openSections(shown)
    choose('menuitemradio', 'Review')
    editor.moveTask = () => Promise.reject(new Error('Refused'))
    fireEvent.click(sectionButton(shown))
    await screen.findByRole('menuitemradio', { name: 'To do' })
    choose('menuitemradio', 'To do')
    first.fail()
    await notices()
    await settle()

    expect(sectionButton(shown).textContent).toMatch(/In progress/)
    expect(sectionButton(shown).textContent).not.toMatch(/Review|To do/)
  })

  it('shows the last known good value when that read fails too', async () => {
    const { reader, editor } = renderEditable()
    const shown = await card()
    const held = hold(editor, 'moveTask')

    await openSections(shown)
    choose('menuitemradio', 'Review')
    reader.fails = true
    held.fail()
    await notices()
    await settle()

    expect(cards()).toHaveLength(1)
    expect(sectionButton(shown).textContent).toMatch(/In progress/)
    expect(sectionButton(shown).textContent).not.toMatch(/Review/)
  })
})

describe('the menu while its options load', () => {
  function slowOptions(editor: {
    readOptions: (boardId: string) => Promise<TaskOptions>
  }): () => void {
    const read = editor.readOptions.bind(editor)
    let release: () => void = () => undefined
    const gate = new Promise<void>(resolve => {
      release = resolve
    })
    editor.readOptions = async boardId => {
      await gate
      return read(boardId)
    }
    return release
  }

  it.each([
    ['section', 'task-field-section', 'menuitemradio', 'To do'],
    ['assignees', 'task-field-assignees', 'menuitemcheckbox', 'Carol Petit']
  ])(
    'tells the user the %s are loading, in a menu that is not empty',
    async (_name, testId, role, firstChoice) => {
      const { editor } = renderEditable()
      const release = slowOptions(editor)
      const shown = await card()

      fireEvent.click(within(shown).getByTestId(testId))

      const menu = await screen.findByRole('menu')
      await waitFor(() => {
        expect(
          within(menu).queryByText(/loading/i) ??
            within(menu).queryByRole('progressbar')
        ).toBeTruthy()
      })
      expect(menu.textContent.trim()).not.toBe('')
      // Nothing to choose yet, nothing chosen by a click on the notice
      expect(within(menu).queryAllByRole(role)).toEqual([])
      release()
      await screen.findByRole(role, { name: firstChoice })
      expect(
        within(screen.getByRole('menu')).queryByText(/loading/i)
      ).toBeNull()
    }
  )
})
