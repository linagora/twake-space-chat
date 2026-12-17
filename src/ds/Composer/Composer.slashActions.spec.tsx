/** @jest-environment jsdom */
// « / » also lists the app actions of the composer (Clément, 2026-12-09:
// « Create a task, meeting, associate meeting etc. »): after the block
// formats and before the bot commands, under their own group label
// (`actionsLabel`, « Actions »): the items of the « + » (a file of the
// computer, Drive, a poll, a meeting, each only when the « + » offers it),
// « Associate a meeting » and « Create a task » (`associateMeeting`, `task`
// props, absent: not listed). Filtered as the formats (prefix of the label,
// any case); picked, « /query » is taken out, the rest of the text stays and
// the action of its other entry point runs.
import { act, fireEvent, screen, within } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'
import {
  TASKS_GREEN,
  hasNoGradient,
  hasNoGreenGradient,
  paintsWithOwnGradient
} from '@/test/tasksAppIcon'

import { Composer, type ComposerProps, type ComposerTrigger } from './Composer'

const LABELS: Record<string, string> = {
  bold: 'Bold',
  italic: 'Italic',
  underline: 'Underline',
  strike: 'Strikethrough',
  link: 'Link',
  ordered_list: 'Numbered list',
  bullet_list: 'Bulleted list',
  quote: 'Quote',
  code: 'Code',
  code_block: 'Code block'
}

const formatting = {
  label: 'Formatting',
  labelFor: (format: string) => LABELS[format] ?? format,
  codeLabel: 'Code field',
  removeCodeLabel: 'Remove the code block',
  linkDialog: {
    title: 'Add a link',
    textLabel: 'Text',
    urlLabel: 'Address',
    invalidLabel: 'Not a web address',
    confirmLabel: 'Add',
    cancelLabel: 'Cancel'
  }
}

const commands: ComposerTrigger = {
  kind: 'command',
  label: 'Commands',
  find: (text, caret) => {
    const match = /^\/([^\s/]*)$/.exec(text.slice(0, caret))
    return match ? { start: 0, query: match[1] ?? '' } : null
  },
  suggest: query =>
    [{ id: 'coffee', label: 'coffee', detail: 'Orders a coffee' }].filter(
      each => each.label.startsWith(query.toLowerCase())
    )
}

interface Own {
  onFile: jest.Mock
  drive: jest.Mock
  poll: jest.Mock
  meeting: jest.Mock
  associate: jest.Mock
  task: jest.Mock
  onSend: jest.Mock
}

/** A composer whose « + » offers everything, and the room both extras. */
const renderComposer = (props: Partial<ComposerProps> = {}): Own => {
  const own: Own = {
    onFile: jest.fn(),
    drive: jest.fn(),
    poll: jest.fn(),
    meeting: jest.fn(),
    associate: jest.fn(),
    task: jest.fn(),
    onSend: jest.fn()
  }
  renderWithTheme(
    <Composer
      placeholder="Message"
      attachLabel="Attach"
      computerLabel="Add from device"
      computerDescription="This device • Attach photos, videos or files"
      attachMenu={{
        closeLabel: 'Close',
        searchPlaceholder: 'Type to search',
        noResultsLabel: query => `No actions found for "${query}"`
      }}
      sendLabel="Send"
      onSend={own.onSend}
      formatting={formatting}
      actionsLabel="Actions"
      onAttach={own.onFile}
      drive={{
        label: 'Drive',
        description: 'Twake Drive • Attach a file from your drive',
        onClick: own.drive
      }}
      poll={{
        label: 'Poll',
        description: 'Polls • Ask a question with options',
        onClick: own.poll
      }}
      meeting={{
        label: 'Schedule a meeting',
        description: 'Calendar • Invite participants to an event',
        onClick: own.meeting
      }}
      associateMeeting={{
        label: 'Associate a meeting',
        onClick: own.associate
      }}
      task={{
        label: 'Create a task',
        description: 'Tasks • Create a task in this chat',
        onClick: own.task
      }}
      {...props}
    />
  )
  return own
}

const field = (): HTMLElement =>
  screen.getByRole('textbox', { name: 'Message' })

const typeInto = (value: string): void => {
  act(() => {
    field().focus()
  })
  field().textContent = value
  const node = field().firstChild ?? field()
  document
    .getSelection()
    ?.setBaseAndExtent(node, value.length, node, value.length)
  fireEvent.input(field())
}

const options = (): HTMLElement[] =>
  within(screen.getByRole('listbox')).getAllByRole('option')

/** The labels of the options listed, without their group label. */
const offered = (): string[] =>
  options().map(each =>
    each.textContent.replace(/(Formatting|Actions|Orders a coffee)$/, '')
  )

const option = (label: RegExp): HTMLElement =>
  within(screen.getByRole('listbox')).getByRole('option', { name: label })

const ACTIONS = [
  'Add from device',
  'Drive',
  'Poll',
  'Schedule a meeting',
  'Associate a meeting',
  'Create a task'
]

describe('« / » lists the app actions of the composer', () => {
  it('lists the formats, then every action, in a room where the composer offers them all', () => {
    renderComposer()
    typeInto('/')

    expect(offered()).toEqual([
      'Code block',
      'Quote',
      'Bulleted list',
      'Numbered list',
      ...ACTIONS
    ])
  })

  it('puts the actions between the formats and the bot commands at the start of the message', () => {
    renderComposer({ triggers: [commands] })
    typeInto('/')

    expect(offered()).toEqual([
      'Code block',
      'Quote',
      'Bulleted list',
      'Numbered list',
      ...ACTIONS,
      'coffee'
    ])
  })

  it('offers the actions at the start of a later line, with no bot command', () => {
    renderComposer({ triggers: [commands] })
    typeInto('Hi\n/')

    expect(offered()).toEqual([
      'Code block',
      'Quote',
      'Bulleted list',
      'Numbered list',
      ...ACTIONS
    ])
  })

  it('names the group of each action « Actions », as the formats name theirs', () => {
    renderComposer()
    typeInto('/')

    ACTIONS.forEach(label => {
      expect(option(new RegExp(`^${label}`)).textContent).toContain('Actions')
    })
    expect(option(/^Quote/).textContent).toContain('Formatting')
  })

  it('draws the icon of each action, as its other entry point', () => {
    renderComposer()
    typeInto('/')

    ACTIONS.forEach(label => {
      expect(
        option(new RegExp(`^${label}`)).querySelector('svg')
      ).not.toBeNull()
    })
  })

  it('gives each action a static test id for the analytics capture', () => {
    renderComposer()
    typeInto('/')

    expect(
      options()
        .slice(4)
        .map(each => each.dataset.testid)
    ).toEqual([
      'slash-action-computer',
      'slash-action-drive',
      'slash-action-poll',
      'slash-action-meeting',
      'slash-action-associate-meeting',
      'slash-action-task'
    ])
  })

  it('shows the green icon of Twake Tasks on « Create a task », the other rows keeping theirs', () => {
    renderComposer()
    typeInto('/')

    expect(paintsWithOwnGradient(option(/^Create a task/), TASKS_GREEN)).toBe(
      true
    )
    expect(hasNoGreenGradient(option(/^Schedule a meeting/))).toBe(true)
  })

  it('keeps the listbox and option roles', () => {
    renderComposer()
    typeInto('/')

    expect(screen.getAllByRole('listbox')).toHaveLength(1)
    expect(options().length).toBe(10)
  })
})

describe('which actions are offered', () => {
  it.each([
    ['a file of the computer', { onAttach: undefined }, 'Add from device'],
    ['Drive', { drive: undefined }, 'Drive'],
    ['a poll', { poll: undefined }, 'Poll'],
    ['a meeting', { meeting: undefined }, 'Schedule a meeting'],
    [
      'to associate a meeting',
      { associateMeeting: undefined },
      'Associate a meeting'
    ],
    ['a task', { task: undefined }, 'Create a task']
  ] as const)(
    'does not list %s where the composer does not offer it',
    (_name, props, label) => {
      renderComposer(props)
      typeInto('/')

      const listed = offered()
      expect(listed).not.toContain(label)
      expect(listed).toHaveLength(9)
    }
  )

  it('lists the formats alone when the composer offers no action', () => {
    renderComposer({
      onAttach: undefined,
      drive: undefined,
      poll: undefined,
      meeting: undefined,
      associateMeeting: undefined,
      task: undefined
    })
    typeInto('/')

    expect(offered()).toEqual([
      'Code block',
      'Quote',
      'Bulleted list',
      'Numbered list'
    ])
  })

  it('lists no action inside a code block', () => {
    renderComposer()
    typeInto('```\n/')

    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('lists nothing for a « / » in the middle of a line', () => {
    renderComposer()
    typeInto('Hi /')

    expect(screen.queryByRole('listbox')).toBeNull()
  })
})

describe('filtering the actions after « / »', () => {
  it('keeps those whose label starts with the query: « /sch » gives Schedule a meeting', () => {
    renderComposer()
    typeInto('/sch')

    expect(offered()).toEqual(['Schedule a meeting'])
  })

  it('whatever the case: « /CRE » gives Create a task', () => {
    renderComposer()
    typeInto('Hi\n/CRE')

    expect(offered()).toEqual(['Create a task'])
  })

  it('filters formats, actions and commands together: « /co » gives Code block and coffee', () => {
    renderComposer({ triggers: [commands] })
    typeInto('/co')

    expect(offered()).toEqual(['Code block', 'coffee'])
  })

  it('does not match inside a label: « /meeting » lists nothing', () => {
    renderComposer()
    typeInto('/meeting')

    expect(screen.queryByRole('listbox')).toBeNull()
  })
})

describe('picking an action after « / »', () => {
  it('Poll, clicked, opens the poll: « /po » taken out, the rest of the text kept, nothing sent', () => {
    const own = renderComposer()
    typeInto('Hi\n/po')

    fireEvent.click(option(/^Poll/))

    expect(own.poll).toHaveBeenCalledTimes(1)
    expect(field().textContent).toBe('Hi\n')
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(own.onSend).not.toHaveBeenCalled()
  })

  it('Schedule a meeting, picked with Enter, runs the meeting action once', () => {
    const own = renderComposer()
    typeInto('/sch')

    fireEvent.keyDown(field(), { key: 'Enter' })

    expect(own.meeting).toHaveBeenCalledTimes(1)
    expect(field().textContent).toBe('')
    expect(own.onSend).not.toHaveBeenCalled()
  })

  it('Drive, picked with Tab, opens the Drive picker', () => {
    const own = renderComposer()
    typeInto('/dr')

    fireEvent.keyDown(field(), { key: 'Tab' })

    expect(own.drive).toHaveBeenCalledTimes(1)
    expect(field().textContent).toBe('')
  })

  it('Associate a meeting runs its action', () => {
    const own = renderComposer()
    typeInto('/ass')

    fireEvent.click(option(/^Associate a meeting/))

    expect(own.associate).toHaveBeenCalledTimes(1)
    expect(field().textContent).toBe('')
  })

  it('Create a task runs its action', () => {
    const own = renderComposer()
    typeInto('/cre')

    fireEvent.click(option(/^Create a task/))

    expect(own.task).toHaveBeenCalledTimes(1)
    expect(field().textContent).toBe('')
  })

  it('the « + » offers the same Create a task, and runs its action', () => {
    const own = renderComposer()

    fireEvent.click(screen.getByRole('button', { name: 'Attach' }))
    fireEvent.click(screen.getByTestId('composer-task'))

    expect(own.task).toHaveBeenCalledTimes(1)
  })

  it('the file of the computer opens the picker of the browser, as the « + » does', () => {
    renderComposer()
    const picker = jest.fn()
    screen.getByTestId('composer-file').addEventListener('click', picker)
    typeInto('/add')

    fireEvent.click(option(/^Add from device/))

    expect(picker).toHaveBeenCalledTimes(1)
    expect(field().textContent).toBe('')
  })

  it('runs one action alone: the others stay unused', () => {
    const own = renderComposer()
    typeInto('/po')

    fireEvent.click(option(/^Poll/))

    expect(own.meeting).not.toHaveBeenCalled()
    expect(own.task).not.toHaveBeenCalled()
    expect(own.drive).not.toHaveBeenCalled()
  })

  it('a bot command picked after the actions still works as before', () => {
    renderComposer({ triggers: [commands] })
    typeInto('/cof')

    fireEvent.keyDown(field(), { key: 'Enter' })

    expect(field().textContent).toBe('/coffee ')
  })
})

// « Create a task with the assistant » (`taskWithAssistant`, Clément,
// 2026-12-09): asks the assistant to make a task of what is typed besides the
// « /query », so it is listed only while the composer holds such a text. Picked,
// it gets that text (the « /query » taken out), the composer is cleared as
// after a send, and nothing is sent.
describe('« Create a task with the assistant »', () => {
  const WITH = 'Create a task with the assistant'
  const withAssistant = (): {
    onClick: jest.Mock
    props: Partial<ComposerProps>
  } => {
    const onClick = jest.fn()
    return {
      onClick,
      props: { taskWithAssistant: { label: WITH, onClick } }
    }
  }

  it('is listed after « Create a task » when the composer holds a text besides the « /query »', () => {
    renderComposer(withAssistant().props)
    typeInto('Call the plumber\n/')

    expect(offered().slice(-2)).toEqual(['Create a task', WITH])
  })

  it('is not listed when the « /query » is all the composer holds', () => {
    renderComposer(withAssistant().props)
    typeInto('/')

    expect(offered()).not.toContain(WITH)
    expect(offered()).toContain('Create a task')
  })

  it('is not listed when the text besides the « /query » is only blanks', () => {
    renderComposer(withAssistant().props)
    typeInto('  \n/')

    expect(offered()).not.toContain(WITH)
  })

  it('is not listed where the composer offers no such action', () => {
    renderComposer()
    typeInto('Call the plumber\n/')

    expect(offered()).not.toContain(WITH)
  })

  it('keeps the plain Task glyph, not the green icon of Twake Tasks', () => {
    renderComposer(withAssistant().props)
    typeInto('Call the plumber\n/')

    expect(hasNoGradient(option(new RegExp(`^${WITH}`)))).toBe(true)
  })

  it('has its own static test id, distinct from the form of Tasks', () => {
    renderComposer(withAssistant().props)
    typeInto('Call the plumber\n/')

    expect(option(new RegExp(`^${WITH}`)).dataset.testid).toBe(
      'slash-action-assistant-task'
    )
    expect(option(/^Create a task(?! with)/).dataset.testid).toBe(
      'slash-action-task'
    )
  })

  it('picked, gives the text typed, « /query » out, then clears the composer and sends nothing', () => {
    const { onClick, props } = withAssistant()
    const own = renderComposer(props)
    typeInto('Call the plumber\n/cre')

    fireEvent.click(option(new RegExp(`^${WITH}`)))

    expect(onClick).toHaveBeenCalledTimes(1)
    expect(onClick).toHaveBeenCalledWith('Call the plumber')
    expect(field().textContent).toBe('')
    expect(own.onSend).not.toHaveBeenCalled()
    expect(own.task).not.toHaveBeenCalled()
  })

  it('picked with Enter does the same', () => {
    const { onClick, props } = withAssistant()
    renderComposer(props)
    typeInto('Call the plumber\n/cre')
    fireEvent.keyDown(field(), { key: 'ArrowDown' })

    fireEvent.keyDown(field(), { key: 'Enter' })

    expect(onClick).toHaveBeenCalledWith('Call the plumber')
    expect(field().textContent).toBe('')
  })
})
