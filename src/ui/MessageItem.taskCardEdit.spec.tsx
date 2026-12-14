/** @jest-environment jsdom */
// The card of a task of Twake Tasks under a message, where the reader may
// edit (the task says `canEdit`): the section and the assignees of the task
// change in place, with two buttons that open a menu, no Save button, the
// choice shown at once and put back, with an error toast, when Tasks refuses.
// Estimate and due date are read only. Opening a menu reads the task again,
// so that a colleague's change is not overwritten; after the last change the
// card shows what Tasks answers, whole. The menus are modal: the rest of the
// page is hidden from the accessibility tree while one is open, so the card
// is read by test id then. Reading the card: MessageItem.taskCard.spec.
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import { aMessage } from '@/test/builders'
import { stubMediaBrowser } from '@/test/renderInChatApp'
import {
  TASK,
  assigneesButton,
  assigneesButtonByRole,
  card,
  cards,
  choose,
  hold,
  holdReads,
  linkOf,
  notices,
  openAssignees,
  openSections,
  renderEditable,
  savedEvents,
  sectionButton,
  sectionButtonByRole,
  settle
} from '@/test/taskCardKit'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))

beforeEach(() => {
  stubMediaBrowser()
})

describe('the card of a task the reader may edit', () => {
  it('names the current section and the current assignees on two buttons', async () => {
    renderEditable()

    const shown = await card()
    expect(sectionButtonByRole(shown).getAttribute('aria-label') ?? '').toMatch(
      /In progress/
    )
    expect(sectionButtonByRole(shown).textContent).toMatch(/In progress/)
    expect(assigneesButtonByRole(shown).textContent).toMatch(
      /Alice Martin.*Bob Durand/
    )
  })

  it('says « No section » for a task in none, and « Nobody » for one with no assignee', async () => {
    renderEditable({
      tasks: {
        'b1/CHAT-12': { ...TASK, status: null, sectionId: null, assignees: [] }
      }
    })

    const shown = await card()
    expect(sectionButton(shown).textContent).toMatch(/No section/)
    expect(assigneesButton(shown).textContent).toMatch(/Nobody/)
  })

  it('shows the estimate and the due date as plain text, not as buttons', async () => {
    renderEditable()

    const shown = await card()
    expect(within(shown).getByText(/3 days/)).toBeTruthy()
    expect(within(shown).getByText(/Dec(ember)? 24/)).toBeTruthy()
    expect(
      within(shown).queryByRole('button', { name: /estimate|due/i })
    ).toBeNull()
  })

  it.each([
    ['one day', 1, /1 day\b/],
    ['half a day', 0.5, /0\.5 days?/]
  ])(
    'says an estimate of %s in the singular or the decimal',
    async (_, estimate, shownAs) => {
      renderEditable({ tasks: { 'b1/CHAT-12': { ...TASK, estimate } } })

      expect(within(await card()).getByText(shownAs)).toBeTruthy()
    }
  )

  it('shows neither an estimate nor a due date that Tasks does not know', async () => {
    renderEditable({
      tasks: { 'b1/CHAT-12': { ...TASK, estimate: null, dueDate: null } }
    })

    const shown = await card()
    expect(within(shown).queryByText(/estimate|\bdays?\b/i)).toBeNull()
    expect(within(shown).queryByText(/due/i)).toBeNull()
  })

  it('reads no options while the message merely shows the card', async () => {
    const { editor } = renderEditable()

    await card()
    await settle()
    expect(editor.optionsAsked).toEqual([])
  })

  it('reads the options of the board when a menu opens, and offers the sections in board order with the current one ticked', async () => {
    const { editor } = renderEditable()

    await openSections(await card())

    expect(editor.optionsAsked).toEqual(['b1'])
    const items = screen.getAllByRole('menuitemradio')
    expect(items.map(item => item.textContent)).toEqual([
      'No section',
      'To do',
      'In progress',
      'Review'
    ])
    expect(
      screen
        .getByRole('menuitemradio', { name: 'In progress' })
        .getAttribute('aria-checked')
    ).toBe('true')
    expect(
      screen
        .getByRole('menuitemradio', { name: 'Review' })
        .getAttribute('aria-checked')
    ).toBe('false')
  })

  it('offers the members of the board for the assignees, the current ones ticked', async () => {
    renderEditable()

    await openAssignees(await card())

    const ticked = (name: string): string | null =>
      screen
        .getByRole('menuitemcheckbox', { name })
        .getAttribute('aria-checked')
    expect(ticked('Alice Martin')).toBe('true')
    expect(ticked('Bob Durand')).toBe('true')
    expect(ticked('Carol Petit')).toBe('false')
  })

  it('saves a section at once with one request, and shows it', async () => {
    const { editor } = renderEditable()
    const shown = await card()

    await openSections(shown)
    choose('menuitemradio', 'Review')

    await waitFor(() => {
      expect(sectionButton(shown).textContent).toMatch(/Review/)
    })
    expect(editor.moves).toEqual([
      { boardId: 'b1', taskId: 't-12', sectionId: 's-review' }
    ])
    // No Save button
    expect(screen.queryByRole('button', { name: /^save/i })).toBeNull()
  })

  it('moves a task to no section by « No section »', async () => {
    const { editor } = renderEditable()
    const shown = await card()

    await openSections(shown)
    choose('menuitemradio', 'No section')

    await waitFor(() => {
      expect(sectionButton(shown).textContent).toMatch(/No section/)
    })
    expect(editor.moves).toEqual([
      { boardId: 'b1', taskId: 't-12', sectionId: null }
    ])
  })

  it('shows the new section before Tasks has answered', async () => {
    const { editor } = renderEditable()
    const shown = await card()
    const held = hold(editor, 'moveTask')

    await openSections(shown)
    choose('menuitemradio', 'Review')

    await waitFor(() => {
      expect(sectionButton(shown).textContent).toMatch(/Review/)
    })
    held.release()
    await settle()
    expect(sectionButton(shown).textContent).toMatch(/Review/)
  })

  it('ticks an assignee and keeps the others', async () => {
    const { editor } = renderEditable()
    const shown = await card()

    await openAssignees(shown)
    choose('menuitemcheckbox', 'Carol Petit')

    await waitFor(() => {
      expect(assigneesButton(shown).textContent).toMatch(/Carol Petit/)
    })
    expect(assigneesButton(shown).textContent).toMatch(/Alice Martin/)
    expect(assigneesButton(shown).textContent).toMatch(/Bob Durand/)
    expect(editor.assigned).toEqual([
      {
        boardId: 'b1',
        taskId: 't-12',
        userIds: ['u-alice', 'u-bob', 'u-carol']
      }
    ])
  })

  it('unticks an assignee and keeps the others', async () => {
    const { editor } = renderEditable()
    const shown = await card()

    await openAssignees(shown)
    choose('menuitemcheckbox', 'Bob Durand')

    await waitFor(() => {
      expect(assigneesButton(shown).textContent).not.toMatch(/Bob Durand/)
    })
    expect(assigneesButton(shown).textContent).toMatch(/Alice Martin/)
    expect(editor.assigned).toEqual([
      { boardId: 'b1', taskId: 't-12', userIds: ['u-alice'] }
    ])
  })

  it('says « Nobody » once the last assignee is unticked', async () => {
    renderEditable({
      tasks: {
        'b1/CHAT-12': {
          ...TASK,
          assignees: [{ displayName: 'Alice Martin', userId: 'u-alice' }]
        }
      }
    })
    const shown = await card()

    await openAssignees(shown)
    choose('menuitemcheckbox', 'Alice Martin')

    await waitFor(() => {
      expect(assigneesButton(shown).textContent).toMatch(/Nobody/)
    })
  })

  it('shows the change on every card of the same task', async () => {
    const link = linkOf('b1', 'CHAT-12')
    renderEditable({
      messages: [
        aMessage({ id: '$1', text: `First ${link}` }),
        aMessage({ id: '$2', text: `Again ${link}` })
      ]
    })
    await waitFor(() => {
      expect(cards()).toHaveLength(2)
    })
    const [first, second] = cards() as [HTMLElement, HTMLElement]

    await openSections(first)
    choose('menuitemradio', 'Review')

    await waitFor(() => {
      expect(sectionButton(second).textContent).toMatch(/Review/)
    })
    expect(sectionButton(first).textContent).toMatch(/Review/)
  })

  it('does not follow the link of the card when a field is pressed', async () => {
    renderEditable()
    const shown = await card()

    for (const button of [sectionButton(shown), assigneesButton(shown)]) {
      expect(button.closest('a')).toBeNull()
    }
    // No button lives inside a link
    for (const link of within(shown).getAllByRole('link'))
      expect(within(link).queryAllByRole('button')).toEqual([])
    // A press on a field is not a click on the link
    const clicks = jest.fn()
    shown.addEventListener('click', event => {
      if ((event.target as HTMLElement).closest('a')) clicks()
    })
    fireEvent.click(sectionButton(shown))
    await screen.findByRole('menuitemradio', { name: 'To do' })
    expect(clicks).not.toHaveBeenCalled()
  })

  it('still opens the task in Tasks from its title and from « Open », in another tab', async () => {
    renderEditable()
    const shown = await card()

    const links = within(shown).getAllByRole('link')
    expect(links.length).toBeGreaterThan(0)
    for (const link of links) {
      expect(link.getAttribute('href')).toBe(linkOf('b1', 'CHAT-12'))
      expect(link.getAttribute('target')).toBe('_blank')
      expect(link.getAttribute('rel')).toContain('noopener')
    }
    expect(
      within(shown).getByRole('link', { name: /Fix the login/ })
    ).toBeTruthy()
    expect(within(shown).getByRole('link', { name: /open/i })).toBeTruthy()
  })
})

describe('the analytics of an edit of the card', () => {
  it('tracks a section changed, once saved, with nothing of the task', async () => {
    const { analytics } = renderEditable()
    const shown = await card()

    await openSections(shown)
    choose('menuitemradio', 'Review')

    await waitFor(() => {
      expect(savedEvents(analytics)).toHaveLength(1)
    })
    expect(savedEvents(analytics)).toEqual([
      { name: 'task_card_section_changed' }
    ])
  })

  it('tracks the assignees changed with how many there are, never who', async () => {
    const { analytics } = renderEditable()
    const shown = await card()

    await openAssignees(shown)
    choose('menuitemcheckbox', 'Carol Petit')

    await waitFor(() => {
      expect(savedEvents(analytics)).toHaveLength(1)
    })
    expect(savedEvents(analytics)).toEqual([
      { name: 'task_card_assignees_changed', count: 3 }
    ])
  })

  it('tracks nothing while Tasks has not answered', async () => {
    const { editor, analytics } = renderEditable()
    const shown = await card()
    const held = hold(editor, 'moveTask')

    await openSections(shown)
    choose('menuitemradio', 'Review')
    await settle()

    expect(savedEvents(analytics)).toEqual([])
    held.release()
    await waitFor(() => {
      expect(savedEvents(analytics)).toHaveLength(1)
    })
  })

  it('tracks nothing when the card is only shown or a menu only opened', async () => {
    const { analytics } = renderEditable()
    const shown = await card()

    await openSections(shown)
    await settle()

    expect(savedEvents(analytics)).toEqual([])
  })
})

describe('when Tasks refuses or cannot be reached', () => {
  it('puts the old section back and says so in a toast, with no event', async () => {
    const { editor, analytics } = renderEditable()
    const shown = await card()
    const held = hold(editor, 'moveTask')

    await openSections(shown)
    choose('menuitemradio', 'Review')
    await waitFor(() => {
      expect(sectionButton(shown).textContent).toMatch(/Review/)
    })
    held.fail()

    expect(await notices()).not.toHaveLength(0)
    await waitFor(() => {
      expect(sectionButton(shown).textContent).toMatch(/In progress/)
    })
    expect(sectionButton(shown).textContent).not.toMatch(/Review/)
    expect(savedEvents(analytics)).toEqual([])
  })

  it('puts the old assignees back and says so in a toast, with no event', async () => {
    const { editor, analytics } = renderEditable()
    const shown = await card()
    const held = hold(editor, 'setAssignees')

    await openAssignees(shown)
    choose('menuitemcheckbox', 'Carol Petit')
    await waitFor(() => {
      expect(assigneesButton(shown).textContent).toMatch(/Carol Petit/)
    })
    held.fail()

    expect(await notices()).not.toHaveLength(0)
    await waitFor(() => {
      expect(assigneesButton(shown).textContent).not.toMatch(/Carol Petit/)
    })
    expect(assigneesButton(shown).textContent).toMatch(/Alice Martin/)
    expect(savedEvents(analytics)).toEqual([])
  })

  it('keeps the card, and says so in a toast, when the options cannot be read', async () => {
    const { editor } = renderEditable()
    const shown = await card()
    editor.fails = true

    fireEvent.click(sectionButton(shown))

    expect(await notices()).not.toHaveLength(0)
    expect(cards()).toHaveLength(1)
    expect(sectionButton(shown).textContent).toMatch(/In progress/)
    expect(screen.queryByRole('menuitemradio')).toBeNull()
  })

  it('lets the reader try again once Tasks is back', async () => {
    const { editor } = renderEditable()
    const shown = await card()
    editor.fails = true
    fireEvent.click(sectionButton(shown))
    await notices()
    editor.fails = false

    await openSections(shown)

    expect(screen.getByRole('menuitemradio', { name: 'Review' })).toBeTruthy()
  })
})

describe('two changes in a row', () => {
  it('never ends with the older section shown when the newer one is chosen while the first is under way', async () => {
    const { editor } = renderEditable()
    const shown = await card()
    const held = hold(editor, 'moveTask')

    await openSections(shown)
    choose('menuitemradio', 'Review')
    // The second change, with the first still under way
    fireEvent.click(sectionButton(shown))
    await screen.findByRole('menuitemradio', { name: 'To do' })
    choose('menuitemradio', 'To do')
    held.release()
    await settle()

    expect(sectionButton(shown).textContent).toMatch(/To do/)
    expect(sectionButton(shown).textContent).not.toMatch(/Review/)
  })

  it('does not put back an old section over a newer one when the first is refused late', async () => {
    const { editor } = renderEditable()
    const shown = await card()
    const saves = editor.moveTask.bind(editor)
    const first = hold(editor, 'moveTask')

    await openSections(shown)
    choose('menuitemradio', 'Review')
    // The second change is not held: Tasks saves it, once the first is over
    editor.moveTask = saves
    fireEvent.click(sectionButton(shown))
    await screen.findByRole('menuitemradio', { name: 'To do' })
    choose('menuitemradio', 'To do')
    await settle()
    first.fail()
    await settle()

    // The newer choice, not « In progress » (before both) nor « Review »
    expect(sectionButton(shown).textContent).toMatch(/To do/)
  })

  it('keeps both assignee changes when they are made one after the other', async () => {
    const { editor } = renderEditable()
    const shown = await card()
    const held = hold(editor, 'setAssignees')

    await openAssignees(shown)
    choose('menuitemcheckbox', 'Carol Petit')
    choose('menuitemcheckbox', 'Bob Durand')
    held.release()
    await settle()

    expect(assigneesButton(shown).textContent).toMatch(/Alice Martin/)
    expect(assigneesButton(shown).textContent).toMatch(/Carol Petit/)
    expect(assigneesButton(shown).textContent).not.toMatch(/Bob Durand/)
  })
})

describe('the keyboard on the card', () => {
  it('reaches the two fields as buttons in the tab order', async () => {
    renderEditable()
    const shown = await card()

    for (const button of [
      sectionButtonByRole(shown),
      assigneesButtonByRole(shown)
    ]) {
      expect(button.tagName).toBe('BUTTON')
      expect(button.tabIndex).toBeGreaterThanOrEqual(0)
      button.focus()
      expect(document.activeElement).toBe(button)
    }
  })

  it('opens a menu with its choices as menu items, and closes it with Escape, the focus back on its button', async () => {
    renderEditable()
    const shown = await card()

    await openSections(shown)
    expect(screen.getByRole('menu')).toBeTruthy()
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })

    await waitFor(() => {
      expect(screen.queryByRole('menu')).toBeNull()
    })
    expect(document.activeElement).toBe(sectionButton(shown))
  })

  it('closes the assignees menu with Escape too, changing nothing', async () => {
    const { editor } = renderEditable()
    const shown = await card()

    await openAssignees(shown)
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })

    await waitFor(() => {
      expect(screen.queryByRole('menu')).toBeNull()
    })
    expect(editor.assigned).toEqual([])
    expect(document.activeElement).toBe(assigneesButton(shown))
  })

  it('tells which field a menu belongs to by the name of the menu', async () => {
    renderEditable()

    await openSections(await card())

    expect(screen.getByRole('menu', { name: /section/i })).toBeTruthy()
  })
})

describe('opening a menu', () => {
  it('reads the task again, so that the choices show what Tasks says now', async () => {
    const { reader } = renderEditable()
    const shown = await card()
    const before = reader.asked.length

    await openSections(shown)

    expect(reader.asked).toHaveLength(before + 1)
  })

  it("offers the assignees of Tasks now: a colleague's change is not overwritten", async () => {
    const { reader, editor } = renderEditable()
    const shown = await card()
    // Tasks has Alice and Bob; a colleague adds Carol after the card was shown
    reader.edit('b1', 't-12', task => ({
      ...task,
      assignees: [
        ...task.assignees,
        { displayName: 'Carol Petit', userId: 'u-carol' }
      ]
    }))

    await openAssignees(shown)
    expect(
      screen
        .getByRole('menuitemcheckbox', { name: 'Carol Petit' })
        .getAttribute('aria-checked')
    ).toBe('true')
    choose('menuitemcheckbox', 'Bob Durand')

    // PUT replaces the whole list: Carol must be in it
    await waitFor(() => {
      expect(editor.assigned).toEqual([
        { boardId: 'b1', taskId: 't-12', userIds: ['u-alice', 'u-carol'] }
      ])
    })
  })

  it('ticks the section of Tasks now, when a colleague moved the task', async () => {
    const { reader } = renderEditable()
    const shown = await card()
    reader.edit('b1', 't-12', task => ({
      ...task,
      sectionId: 's-review',
      status: 'Review'
    }))

    await openSections(shown)

    expect(
      screen
        .getByRole('menuitemradio', { name: 'Review' })
        .getAttribute('aria-checked')
    ).toBe('true')
    expect(
      screen
        .getByRole('menuitemradio', { name: 'In progress' })
        .getAttribute('aria-checked')
    ).toBe('false')
  })

  it.each([
    ['section', 'task-field-section', 'menuitemradio'],
    ['assignees', 'task-field-assignees', 'menuitemcheckbox']
  ])(
    'shows no choice of the %s until the task is read again',
    async (_name, testId, role) => {
      const { reader, editor } = renderEditable()
      const shown = await card()
      const release = holdReads(reader)

      fireEvent.click(within(shown).getByTestId(testId))

      const menu = await screen.findByRole('menu')
      // The options are there, the task is not: nothing to choose yet
      await waitFor(() => {
        expect(editor.optionsAsked).toEqual(['b1'])
      })
      await settle()
      expect(within(menu).queryAllByRole(role)).toEqual([])
      expect(within(menu).queryByText(/loading/i)).toBeTruthy()
      release()
      await waitFor(() => {
        expect(within(screen.getByRole('menu')).getAllByRole(role)).not.toEqual(
          []
        )
      })
    }
  )
})

describe('Escape on a menu', () => {
  it.each([
    ['section', 'task-field-section'],
    ['assignees', 'task-field-assignees']
  ])(
    'closes the %s menu only: the page around it does not hear it',
    async (_name, testId) => {
      const onPageKeyDown = jest.fn()
      document.addEventListener('keydown', onPageKeyDown)
      try {
        renderEditable({ onPageKeyDown })
        const shown = await card()

        fireEvent.click(within(shown).getByTestId(testId))
        await screen.findByRole('menu')
        fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })

        await waitFor(() => {
          expect(screen.queryByRole('menu')).toBeNull()
        })
        expect(onPageKeyDown).not.toHaveBeenCalled()
      } finally {
        document.removeEventListener('keydown', onPageKeyDown)
      }
    }
  )
})
