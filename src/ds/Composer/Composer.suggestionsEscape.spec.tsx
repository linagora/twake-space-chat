/** @jest-environment jsdom */
import { act, fireEvent, render, screen } from '@testing-library/react'

import { createTheme, ThemeProvider } from '@linagora/twake-mui'

import { Composer, type ComposerTrigger } from './Composer'
import { findMentionQuery } from './findMentionQuery'
import { findRoomQuery } from './findRoomQuery'

const theme = createTheme({ cssVariables: true })

const people: ComposerTrigger = {
  kind: 'mention',
  label: 'People',
  find: findMentionQuery,
  suggest: query =>
    [
      { id: '@alice:example.org', label: 'Alice' },
      { id: '@albert:example.org', label: 'Albert' }
    ].filter(each => each.label.toLowerCase().startsWith(query.toLowerCase()))
}
const rooms: ComposerTrigger = {
  kind: 'room',
  label: 'Rooms',
  find: findRoomQuery,
  suggest: () => [{ id: '!general:example.org', label: 'general' }]
}

const renderComposer = (onSend: () => void = () => undefined): HTMLElement => {
  render(
    <ThemeProvider theme={theme}>
      <Composer
        placeholder="Message"
        attachLabel="Attach"
        sendLabel="Send"
        onSend={onSend}
        triggers={[people, rooms]}
      />
    </ThemeProvider>
  )
  return screen.getByRole('textbox', { name: 'Message' })
}

const type = (field: HTMLElement, value: string): void => {
  act(() => {
    field.focus()
  })
  field.textContent = value
  const node = field.firstChild ?? field
  document
    .getSelection()
    ?.setBaseAndExtent(node, value.length, node, value.length)
  fireEvent.input(field)
}

const typeThenEscape = (field: HTMLElement, value: string): void => {
  type(field, value)
  expect(screen.getByRole('listbox', { name: 'People' })).toBeTruthy()
  fireEvent.keyDown(field, { key: 'Escape' })
  expect(screen.queryByRole('listbox')).toBeNull()
}

describe('suggestions of the composer after Escape', () => {
  it('offers the people again when « @ » is typed anew in the emptied field', () => {
    const input = renderComposer()
    typeThenEscape(input, '@')

    type(input, '')
    type(input, '@')

    expect(screen.getByRole('listbox', { name: 'People' })).toBeTruthy()
    expect(screen.getAllByRole('option')).toHaveLength(2)
  })

  it('offers the rooms when « # » is typed in the emptied field', () => {
    const input = renderComposer()
    typeThenEscape(input, '@')

    type(input, '')
    type(input, '#')

    expect(screen.getByRole('listbox', { name: 'Rooms' })).toBeTruthy()
  })

  it('offers the rooms when « # » is typed over the dismissed « @ »', () => {
    const input = renderComposer()
    typeThenEscape(input, '@')

    type(input, '#')

    expect(screen.getByRole('listbox', { name: 'Rooms' })).toBeTruthy()
  })

  it('offers the people again when the « @ » is erased and typed anew after other words', () => {
    const input = renderComposer()
    typeThenEscape(input, 'Hi @al')

    type(input, 'Hi ')
    type(input, 'Hi @')

    expect(screen.getByRole('listbox', { name: 'People' })).toBeTruthy()
  })

  it('offers the people again in the message that follows the one sent', () => {
    const onSend = jest.fn()
    const input = renderComposer(onSend)
    typeThenEscape(input, '@')
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSend).toHaveBeenCalled()
    expect(input.textContent).toBe('')

    type(input, '@')

    expect(screen.getByRole('listbox', { name: 'People' })).toBeTruthy()
  })

  it('keeps the list closed while the same word is typed on', () => {
    const input = renderComposer()
    typeThenEscape(input, '@')

    type(input, '@a')
    expect(screen.queryByRole('listbox')).toBeNull()
    type(input, '@al')
    expect(screen.queryByRole('listbox')).toBeNull()
  })
})
