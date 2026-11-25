/** @jest-environment jsdom */
// « / » lists the block formats (Quentin, 2026-11-25, as BlockNote or
// Notion; asked by Clément): at the start of a line, outside a code block,
// Code block, Quote, Bulleted list and Numbered list, filtered by what
// follows the « / » (a case-insensitive prefix of the label). At the start
// of the message the bot commands follow the formats in the same list;
// elsewhere the formats alone; with no bot too. A pick removes « /query »
// and applies the format as its toolbar button does (the code card of D35,
// « > », « - », « 1. »); nothing is sent.
import { act, fireEvent, screen, within } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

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

// The commands of a bot, as ConversationComposer offers them (MSC4332): a
// « /word » at the very start of the message
const commands: ComposerTrigger = {
  kind: 'command',
  label: 'Commands',
  find: (text, caret) => {
    const match = /^\/([^\s/]*)$/.exec(text.slice(0, caret))
    return match ? { start: 0, query: match[1] ?? '' } : null
  },
  suggest: query =>
    [
      { id: 'coffee', label: 'coffee', detail: 'Orders a coffee' },
      { id: 'help', label: 'help', detail: 'Lists the commands' }
    ].filter(each => each.label.startsWith(query.toLowerCase()))
}

const renderComposer = (props: Partial<ComposerProps> = {}): void => {
  renderWithTheme(
    <Composer
      placeholder="Message"
      attachLabel="Attach"
      sendLabel="Send"
      onSend={() => undefined}
      formatting={formatting}
      {...props}
    />
  )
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

/** The labels of the options listed, in their order. */
const offered = (): string[] =>
  within(screen.getByRole('listbox'))
    .getAllByRole('option')
    .map(option => option.textContent)

const option = (label: RegExp): HTMLElement =>
  within(screen.getByRole('listbox')).getByRole('option', { name: label })

const FORMATS = [/^Code block/, /^Quote/, /^Bulleted list/, /^Numbered list/]

const expectFormatsOnly = (): void => {
  const listed = offered()
  expect(listed).toHaveLength(4)
  FORMATS.forEach((label, index) => {
    expect(listed[index]).toMatch(label)
  })
}

describe('« / » lists the block formats', () => {
  it('lists Code block, Quote, Bulleted list and Numbered list on « / » in a room with no bot', () => {
    renderComposer()
    typeInto('/')

    expectFormatsOnly()
  })

  it('lists the formats alone at the start of a later line, never the bot commands', () => {
    renderComposer({ triggers: [commands] })
    typeInto('Hi\n/')

    expectFormatsOnly()
    expect(screen.queryByRole('option', { name: /^help/ })).toBeNull()
  })

  it('at the start of the message, follows the formats with the bot commands in the same list', () => {
    renderComposer({ triggers: [commands] })
    typeInto('/')

    expect(screen.getAllByRole('listbox')).toHaveLength(1)
    const listed = offered()
    expect(listed).toHaveLength(6)
    FORMATS.forEach((label, index) => {
      expect(listed[index]).toMatch(label)
    })
    expect(listed[4]).toMatch(/^coffee/)
    expect(listed[5]).toMatch(/^help/)
  })

  it('at the start of the message with bot commands, the list keeps the name of the commands', () => {
    renderComposer({ triggers: [commands] })
    typeInto('/')

    expect(screen.getByRole('listbox', { name: 'Commands' })).toBeTruthy()
  })

  it('formats alone are listed under the name of the formatting: no bot', () => {
    renderComposer()
    typeInto('/')

    expect(screen.getByRole('listbox', { name: 'Formatting' })).toBeTruthy()
  })

  it('formats alone are listed under the name of the formatting: start of a later line', () => {
    renderComposer({ triggers: [commands] })
    typeInto('Hi\n/')

    expect(screen.getByRole('listbox', { name: 'Formatting' })).toBeTruthy()
  })

  it('lists nothing for a « / » in the middle of a line', () => {
    renderComposer({ triggers: [commands] })
    typeInto('Hi /')

    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('lists nothing without the formatting of the composer', () => {
    renderComposer({ formatting: undefined })
    typeInto('/')

    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('keeps the formats whose label starts with what follows « / »: « /co » gives Code block', () => {
    renderComposer()
    typeInto('/co')

    const listed = offered()
    expect(listed).toHaveLength(1)
    expect(listed[0]).toMatch(/^Code block/)
  })

  it('filters whatever the case: « /QU » gives Quote', () => {
    renderComposer()
    typeInto('Hi\n/QU')

    const listed = offered()
    expect(listed).toHaveLength(1)
    expect(listed[0]).toMatch(/^Quote/)
  })

  it('filters the formats and the commands together at the start of the message: « /co »', () => {
    renderComposer({ triggers: [commands] })
    typeInto('/co')

    const listed = offered()
    expect(listed).toHaveLength(2)
    expect(listed[0]).toMatch(/^Code block/)
    expect(listed[1]).toMatch(/^coffee/)
  })

  it('lists nothing when no format starts with the query', () => {
    renderComposer()
    typeInto('/xyz')

    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('is not offered inside a code block', () => {
    renderComposer()
    typeInto('```\n/')

    expect(screen.queryByRole('listbox')).toBeNull()
  })
})

describe('picking a format after « / »', () => {
  it('Code block opens the code card, « /code » taken out of the text, nothing sent', () => {
    const onSend = jest.fn()
    renderComposer({ onSend })
    typeInto('/code')

    fireEvent.click(option(/^Code block/))

    expect(screen.getByTestId('composer-code-card')).toBeTruthy()
    expect(screen.getByRole('textbox', { name: 'Code field' })).toBeTruthy()
    expect(field().textContent).not.toContain('/code')
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(onSend).not.toHaveBeenCalled()
  })

  it('Quote, picked with Enter, writes « > » in place of « /qu », nothing sent', () => {
    const onSend = jest.fn()
    renderComposer({ onSend })
    typeInto('Hi\n/qu')

    fireEvent.keyDown(field(), { key: 'Enter' })

    expect(field().textContent).toBe('Hi\n> ')
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(onSend).not.toHaveBeenCalled()
  })

  it('Bulleted list, picked with Tab, writes « - »', () => {
    renderComposer()
    typeInto('/bu')

    fireEvent.keyDown(field(), { key: 'Tab' })

    expect(field().textContent).toBe('- ')
  })

  it('Numbered list writes « 1. »', () => {
    renderComposer()
    typeInto('/')

    fireEvent.click(option(/^Numbered list/))

    expect(field().textContent).toBe('1. ')
  })

  it('moves through the list with the arrows: ↓ then Enter picks Quote', () => {
    renderComposer()
    typeInto('/')

    fireEvent.keyDown(field(), { key: 'ArrowDown' })
    fireEvent.keyDown(field(), { key: 'Enter' })

    expect(field().textContent).toBe('> ')
  })

  it('a bot command picked from the same list is written as today: « /help »', () => {
    const onSend = jest.fn()
    renderComposer({ triggers: [commands], onSend })
    typeInto('/')

    fireEvent.click(option(/^help/))

    expect(field().textContent).toBe('/help ')
    expect(onSend).not.toHaveBeenCalled()
  })

  it('Escape closes the list and leaves « / » in the text', () => {
    renderComposer()
    typeInto('/')
    expect(screen.getByRole('listbox')).toBeTruthy()

    fireEvent.keyDown(field(), { key: 'Escape' })

    expect(screen.queryByRole('listbox')).toBeNull()
    expect(field().textContent).toBe('/')
  })
})
