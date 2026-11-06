/** @jest-environment jsdom */
import { act, fireEvent, render, screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { createTheme, ThemeProvider } from '@linagora/twake-mui'

import { Composer, type ComposerTrigger } from './Composer'
import { isInCodeBlock } from './isInCodeBlock'

const theme = createTheme({ cssVariables: true })

// The text of the composer is a contenteditable: the browser writes the
// page, then says so with an input event
const selectIn = (field: HTMLElement, start: number, end: number): void => {
  const node = field.firstChild ?? field
  document.getSelection()?.setBaseAndExtent(node, start, node, end)
}
const typeInto = (
  field: HTMLElement,
  value: string,
  caret = value.length
): void => {
  field.focus()
  field.textContent = value
  selectIn(field, caret, caret)
  fireEvent.input(field)
}

const everyMedia = {
  matches: true,
  addEventListener: () => undefined,
  removeEventListener: () => undefined
}

const renderComposer = (
  props: Partial<Parameters<typeof Composer>[0]> = {}
): void => {
  render(
    <ThemeProvider theme={theme}>
      <Composer
        placeholder="Message"
        attachLabel="Attach"
        sendLabel="Send"
        onSend={() => undefined}
        {...props}
      />
    </ThemeProvider>
  )
}

describe('Composer', () => {
  it('centres its placeholder on the text line, not on the toolbar above it', () => {
    renderComposer()
    const input = screen.getByRole('textbox', { name: 'Message' })
    expect(getComputedStyle(input).position).toBe('relative')
  })

  it('shows the microphone outside the field while empty, Send once there is text', () => {
    renderComposer({ voice: { label: 'Record', onClick: () => undefined } })
    expect(screen.getByRole('button', { name: 'Record' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull()

    typeInto(screen.getByRole('textbox', { name: 'Message' }), 'hi')
    expect(screen.getByRole('button', { name: 'Send' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Record' })).toBeNull()
  })

  it('asks to correct the last message on ↑ when it is empty, not when it holds text', () => {
    const onEditLast = jest.fn(() => true)
    renderComposer({ onEditLast })
    const input = screen.getByRole('textbox', { name: 'Message' })

    fireEvent.keyDown(input, { key: 'ArrowUp' })
    expect(onEditLast).toHaveBeenCalledTimes(1)

    typeInto(input, 'typing')
    fireEvent.keyDown(input, { key: 'ArrowUp' })
    expect(onEditLast).toHaveBeenCalledTimes(1)
  })

  it('leaves the Enter that ends a composition to it, and sends on the next', () => {
    const onSend = jest.fn()
    renderComposer({ onSend })
    const input = screen.getByRole('textbox', { name: 'Message' })

    typeInto(input, 'déjà')
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
    expect(onSend).not.toHaveBeenCalled()

    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSend).toHaveBeenCalledTimes(1)
    expect(onSend).toHaveBeenCalledWith('déjà', [])
  })

  it('makes a new line on Enter inside a code block instead of sending', () => {
    const onSend = jest.fn()
    renderComposer({ onSend })
    const input = screen.getByRole('textbox', { name: 'Message' })

    typeInto(input, '```\ncode')
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSend).not.toHaveBeenCalled()

    typeInto(input, 'plain')
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSend).toHaveBeenCalledWith('plain', [])
  })

  it('picks a file at once from the « + » alone, and offers Drive and a poll in its menu', () => {
    const onAttach = jest.fn()
    const { unmount } = render(
      <ThemeProvider theme={theme}>
        <Composer
          placeholder="Message"
          attachLabel="Attach"
          sendLabel="Send"
          onSend={() => undefined}
          onAttach={onAttach}
        />
      </ThemeProvider>
    )
    const pickFile = jest.spyOn(HTMLInputElement.prototype, 'click')
    fireEvent.click(screen.getByRole('button', { name: 'Attach' }))
    expect(pickFile).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('menu')).toBeNull()
    unmount()

    const openDrive = jest.fn()
    renderComposer({
      onAttach,
      computerLabel: 'From this computer',
      drive: { label: 'From Twake Drive', onClick: openDrive },
      poll: { label: 'Poll', onClick: () => undefined }
    })
    const plus = screen.getByRole('button', { name: 'Attach' })
    expect(plus.getAttribute('aria-haspopup')).toBe('menu')
    fireEvent.click(plus)
    fireEvent.click(
      screen.getByRole('menuitem', { name: 'From this computer' })
    )
    expect(pickFile).toHaveBeenCalledTimes(2)
    fireEvent.click(plus)
    expect(screen.getByRole('menuitem', { name: 'Poll' })).toBeTruthy()
    fireEvent.click(screen.getByRole('menuitem', { name: 'From Twake Drive' }))
    expect(openDrive).toHaveBeenCalled()
    pickFile.mockRestore()
  })

  it('formats the selection from the toolbar and from a shortcut', () => {
    const onFormat = jest.fn()
    renderComposer({
      formatting: {
        label: 'Formatting',
        labelFor: f => f,
        onFormat,
        codeLabel: 'Code',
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
    })
    const input = screen.getByRole('textbox', {
      name: 'Message'
    })
    // Always shown, no tab to unfold it
    expect(screen.queryByRole('button', { name: 'Formatting' })).toBeNull()
    expect(screen.getByRole('toolbar', { name: 'Formatting' })).toBeTruthy()
    // Every format at once, no arrow to unfold them
    expect(screen.getByRole('button', { name: 'quote' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'More formats' })).toBeNull()

    typeInto(input, 'hello')
    selectIn(input, 0, 5)
    fireEvent.click(screen.getByRole('button', { name: 'bold' }))
    expect(input.textContent).toBe('**hello**')
    expect(onFormat).toHaveBeenLastCalledWith('bold', 'pointer')

    selectIn(input, 9, 9)
    fireEvent.keyDown(input, {
      key: 'c',
      code: 'KeyC',
      ctrlKey: true,
      metaKey: true,
      altKey: true,
      shiftKey: true
    })
    fireEvent.keyDown(input, {
      key: 'c',
      code: 'KeyC',
      ctrlKey: true,
      altKey: true,
      shiftKey: true
    })
    // The code block is a card of its own, its fences out of the text
    expect(input.textContent).toBe('**hello**')
    expect(screen.getByRole('textbox', { name: 'Code' })).toBeTruthy()
    expect(onFormat).toHaveBeenLastCalledWith('code_block', 'keyboard')
  })

  it('adds a link through the dialog', () => {
    renderComposer({
      formatting: {
        label: 'Formatting',
        labelFor: f => f,
        codeLabel: 'Code',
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
    })
    const input = screen.getByRole('textbox', {
      name: 'Message'
    })
    typeInto(input, 'see docs')
    selectIn(input, 4, 8)
    fireEvent.click(screen.getByRole('button', { name: 'link' }))
    expect(screen.getByLabelText<HTMLInputElement>('Text').value).toBe('docs')
    const add = screen.getByRole('button', { name: 'Add' })
    fireEvent.change(screen.getByLabelText('Address'), {
      target: { value: 'nope' }
    })
    expect(screen.getByText('Not a web address')).toBeTruthy()
    expect(add.hasAttribute('disabled')).toBe(true)
    fireEvent.change(screen.getByLabelText('Address'), {
      target: { value: 'www.a.b' }
    })
    fireEvent.click(add)
    expect(input.textContent).toBe('see [docs](https://www.a.b)')
  })

  it('turns « ``` » then Enter into a card, and sends it as a fenced block', () => {
    const onSend = jest.fn()
    renderComposer({
      onSend,
      formatting: {
        label: 'Formatting',
        labelFor: f => f,
        codeLabel: 'Code',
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
    })
    const input = screen.getByRole('textbox', {
      name: 'Message'
    })
    typeInto(input, 'see\n```', 7)
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSend).not.toHaveBeenCalled()

    const code = screen.getByRole<HTMLTextAreaElement>('textbox', {
      name: 'Code'
    })
    fireEvent.change(code, { target: { value: 'if x:\n    y()' } })
    fireEvent.keyDown(code, { key: 'Enter', ctrlKey: true })
    expect(onSend).toHaveBeenCalledWith('see\n```\nif x:\n    y()\n```', [])
  })

  describe('emojis after « : »', () => {
    const emojis: ComposerTrigger = {
      kind: 'emoji',
      label: 'Emojis',
      find: (text, caret) => {
        const match = /(?:^|\s):([a-z][a-z0-9_+-]*)$/i.exec(
          text.slice(0, caret)
        )
        if (!match || isInCodeBlock(text, caret)) return null
        const query = match[1] ?? ''
        return { start: caret - query.length - 1, query }
      },
      suggest: query =>
        [
          { id: 'smiley', label: ':smiley:', insert: '😃' },
          { id: 'smile', label: ':smile:', insert: '😄' }
        ].filter(each => each.id.startsWith(query))
    }
    const triggers = [emojis]
    const typeIn = (value: string): HTMLElement => {
      const input = screen.getByRole('textbox', {
        name: 'Message'
      })
      typeInto(input, value)
      return input
    }

    it('replaces the name with the emoji chosen by the arrows and Enter', () => {
      const onSend = jest.fn()
      renderComposer({ onSend, triggers })
      const input = typeIn('Hi :smi')

      const list = screen.getByRole('listbox', { name: 'Emojis' })
      const options = screen.getAllByRole('option')
      expect(options).toHaveLength(2)
      expect(input.getAttribute('aria-controls')).toBe(list.id)
      expect(input.getAttribute('aria-activedescendant')).toBe(options[0]?.id)

      fireEvent.keyDown(input, { key: 'ArrowDown' })
      expect(input.getAttribute('aria-activedescendant')).toBe(options[1]?.id)
      expect(options[1]?.getAttribute('aria-selected')).toBe('true')

      fireEvent.keyDown(input, { key: 'Enter' })
      expect(input.textContent).toBe('Hi 😄')
      expect(onSend).not.toHaveBeenCalled()
      expect(screen.queryByRole('listbox')).toBeNull()

      // The list closed, Enter sends again; an emoji is no mention
      fireEvent.keyDown(input, { key: 'Enter' })
      expect(onSend).toHaveBeenCalledWith('Hi 😄', [])
    })

    it('inserts on Tab and on a click', () => {
      renderComposer({ triggers })
      const input = typeIn(':smiley')
      fireEvent.keyDown(input, { key: 'Tab' })
      expect(input.textContent).toBe('😃')

      typeIn('😃 :smi')
      // jsdom splits the name around the <mark> of the typed letters
      const smile = screen
        .getAllByRole('option')
        .find(each => each.textContent === ':smile:')
      if (!smile) throw new Error('no :smile: option')
      fireEvent.click(smile)
      expect(input.textContent).toBe('😃 😄')
    })

    it('closes on Escape and leaves the text as typed', () => {
      renderComposer({ triggers })
      const input = typeIn('Hi :sm')
      fireEvent.keyDown(input, { key: 'Escape' })
      expect(screen.queryByRole('listbox')).toBeNull()
      expect(input.textContent).toBe('Hi :sm')
    })

    it('offers nothing inside a code block', () => {
      renderComposer({ triggers })
      typeIn('```\n:sm')
      expect(screen.queryByRole('listbox')).toBeNull()
    })
  })

  it('unfolds the Scribe in place of the formats, and replaces the text with its answer', async () => {
    const onPick = jest.fn<Promise<string | null>, [string, string]>(() =>
      Promise.resolve('Bonjour le monde\n')
    )
    renderComposer({
      formatting: {
        label: 'Formatting',
        labelFor: f => f,
        codeLabel: 'Code',
        removeCodeLabel: 'Remove the code block',
        linkDialog: {
          title: 'Add a link',
          textLabel: 'Text',
          urlLabel: 'Address',
          invalidLabel: 'Not a web address',
          confirmLabel: 'Add',
          cancelLabel: 'Cancel'
        }
      },
      scribe: {
        label: 'Scribe',
        optionsLabel: 'Scribe options',
        options: [
          { name: 'correct-grammar' },
          { name: 'translate', options: [{ name: 'translate-french' }] }
        ],
        labelFor: name => name,
        iconFor: () => null,
        onPick
      }
    })
    const input = screen.getByRole('textbox', {
      name: 'Message'
    })
    const toggle = screen.getByRole('button', { name: 'Scribe' })
    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(screen.queryByRole('toolbar', { name: 'Formatting' })).toBeNull()
    // Nothing to work on yet
    const correct = screen.getByRole<HTMLButtonElement>('button', {
      name: 'correct-grammar'
    })
    expect(correct.disabled).toBe(true)

    typeInto(input, 'helo world')
    fireEvent.click(screen.getByRole('button', { name: 'translate' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'translate-french' }))
    expect(onPick).toHaveBeenCalledWith('translate-french', 'helo world')
    // At once, without a dialog
    await act(() => Promise.resolve())
    expect(input.textContent).toBe('Bonjour le monde')

    fireEvent.click(toggle)
    expect(screen.getByRole('toolbar', { name: 'Formatting' })).toBeTruthy()
  })

  describe('on a phone', () => {
    const matchMedia = window.matchMedia
    beforeEach(() => {
      window.matchMedia = jest.fn().mockReturnValue(everyMedia)
    })
    afterEach(() => {
      window.matchMedia = matchMedia
    })

    it('has no formatting bar, and the Scribe is an icon that opens its options', async () => {
      const onPick = jest.fn<Promise<string | null>, [string, string]>(() =>
        Promise.resolve('Hello')
      )
      renderComposer({
        formatting: {
          label: 'Formatting',
          labelFor: f => f,
          codeLabel: 'Code',
          removeCodeLabel: 'Remove the code block',
          linkDialog: {
            title: 'Add a link',
            textLabel: 'Text',
            urlLabel: 'Address',
            invalidLabel: 'Not a web address',
            confirmLabel: 'Add',
            cancelLabel: 'Cancel'
          }
        },
        scribe: {
          label: 'Scribe',
          optionsLabel: 'Scribe options',
          options: [{ name: 'correct-grammar' }],
          labelFor: name => name,
          iconFor: () => null,
          onPick
        }
      })
      expect(screen.queryByRole('toolbar', { name: 'Formatting' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'bold' })).toBeNull()

      const toggle = screen.getByRole('button', { name: 'Scribe' })
      // An icon, its name is no text on the screen
      expect(toggle.textContent).toBe('')
      expect(toggle.getAttribute('aria-expanded')).toBe('false')
      expect(screen.queryByRole('group', { name: 'Scribe options' })).toBeNull()

      fireEvent.click(toggle)
      expect(toggle.getAttribute('aria-expanded')).toBe('true')
      expect(screen.getByRole('group', { name: 'Scribe options' })).toBeTruthy()

      const input = screen.getByRole('textbox', { name: 'Message' })
      typeInto(input, 'helo')
      fireEvent.click(screen.getByRole('button', { name: 'correct-grammar' }))
      expect(onPick).toHaveBeenCalledWith('correct-grammar', 'helo')
      expect(screen.getByTestId('scribe').getAttribute('aria-busy')).toBe(
        'true'
      )
      await act(() => Promise.resolve())
      expect(input.textContent).toBe('Hello')
      expect(screen.getByTestId('scribe').getAttribute('aria-busy')).toBe(
        'false'
      )

      fireEvent.click(toggle)
      expect(screen.queryByRole('group', { name: 'Scribe options' })).toBeNull()
      // Still no bar once the Scribe is closed
      expect(screen.queryByRole('toolbar', { name: 'Formatting' })).toBeNull()
    })

    it('shows no row over the text without a Scribe', () => {
      renderComposer({
        formatting: {
          label: 'Formatting',
          labelFor: f => f,
          codeLabel: 'Code',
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
      })
      expect(screen.queryByRole('toolbar', { name: 'Formatting' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Scribe' })).toBeNull()
    })
  })

  it('puts the caret after a name inserted from outside, ready to write on', async () => {
    const props = {
      placeholder: 'Message',
      attachLabel: 'Attach',
      sendLabel: 'Send',
      onSend: () => undefined
    }
    const { rerender } = render(
      <ThemeProvider theme={theme}>
        <Composer {...props} />
      </ThemeProvider>
    )
    const input = screen.getByRole('textbox', { name: 'Message' })
    typeInto(input, 'hello', 0)
    rerender(
      <ThemeProvider theme={theme}>
        <Composer
          {...props}
          insertion={{
            id: 1,
            suggestion: { id: '@bob:x', label: 'bob' }
          }}
        />
      </ThemeProvider>
    )
    await act(
      () =>
        new Promise(resolve => {
          requestAnimationFrame(resolve)
        })
    )
    expect(input.textContent).toBe('bob hello')
    expect(document.getSelection()?.focusOffset).toBe(4)
  })

  it('never inserts the same name again when it is mounted again', () => {
    const props = {
      placeholder: 'Message',
      attachLabel: 'Attach',
      sendLabel: 'Send',
      onSend: () => undefined,
      insertion: { id: 2, suggestion: { id: '@bob:x', label: 'bob' } }
    }
    const onTextChange = jest.fn()
    const { rerender } = render(
      <ThemeProvider theme={theme}>
        <Composer key="a" {...props} />
      </ThemeProvider>
    )
    // A draft changed in another tab mounts the composer again (D512)
    rerender(
      <ThemeProvider theme={theme}>
        <Composer
          key="b"
          {...props}
          initialText="hello"
          onTextChange={onTextChange}
        />
      </ThemeProvider>
    )
    expect(screen.getByRole('textbox', { name: 'Message' }).textContent).toBe(
      'hello'
    )
    expect(onTextChange).not.toHaveBeenCalled()
  })

  // jsdom matches `:focus-visible` as `:focus`: a focused title is one a key
  // focused, as after Enter in Spotchat
  it('leaves a keyboard user on the title, unless it was opened to write in (D509)', async () => {
    window.matchMedia = jest.fn().mockReturnValue(everyMedia)
    const title = document.createElement('h1')
    title.tabIndex = -1
    document.body.append(title)
    const frame = (): Promise<void> =>
      act(
        () =>
          new Promise<void>(resolve => {
            requestAnimationFrame(() => {
              resolve()
            })
          })
      )

    title.focus()
    renderComposer({ focusKey: '!a' })
    await frame()
    expect(document.activeElement).toBe(title)

    title.focus()
    renderComposer({ focusKey: '!b', autoFocus: true, placeholder: 'Write' })
    await frame()
    await frame()
    expect(document.activeElement).toBe(
      screen.getByRole('textbox', { name: 'Write' })
    )
    title.remove()
  })

  // Pins of the effects of the composer, before their dependencies change
  describe('what moves the caret, and only then', () => {
    const frame = (): Promise<void> =>
      act(
        () =>
          new Promise<void>(resolve => {
            requestAnimationFrame(() => {
              resolve()
            })
          })
      )
    const base = {
      placeholder: 'Message',
      attachLabel: 'Attach',
      sendLabel: 'Send'
    }
    const field = (): HTMLElement =>
      screen.getByRole('textbox', { name: 'Message' })
    beforeEach(() => {
      window.matchMedia = jest.fn().mockReturnValue(everyMedia)
    })
    const leaveField = (): void => {
      act(() => {
        field().blur()
      })
      expect(document.activeElement).toBe(document.body)
    }

    it('inserts each new « Mention » once at the caret, and sends the names as picked', async () => {
      const onSend = jest.fn()
      const bob = { id: '@bob:x', label: 'bob' }
      const ann = { id: '@ann:x', label: 'ann' }
      const { rerender } = render(
        <ThemeProvider theme={theme}>
          <Composer {...base} onSend={onSend} />
        </ThemeProvider>
      )
      const at = (insertion: { id: number; suggestion: typeof bob }): void => {
        rerender(
          <ThemeProvider theme={theme}>
            <Composer {...base} onSend={onSend} insertion={insertion} />
          </ThemeProvider>
        )
      }
      at({ id: 9001, suggestion: bob })
      await frame()
      expect(field().textContent).toBe('bob ')

      // Writing on after it never inserts the name again
      typeInto(field(), 'bob hi ')
      await frame()
      expect(field().textContent).toBe('bob hi ')
      // Nor does a render with the same insertion
      at({ id: 9001, suggestion: bob })
      await frame()
      expect(field().textContent).toBe('bob hi ')

      // A new one goes where the caret is now
      at({ id: 9002, suggestion: ann })
      await frame()
      expect(field().textContent).toBe('bob hi ann ')
      expect(document.getSelection()?.focusOffset).toBe(11)

      fireEvent.click(screen.getByRole('button', { name: 'Send' }))
      expect(onSend).toHaveBeenCalledWith(expect.any(String), [bob, ann])
    })

    it('takes the focus once as it appears, never back from where the user went', async () => {
      const { rerender } = render(
        <ThemeProvider theme={theme}>
          <Composer
            {...base}
            onSend={() => undefined}
            autoFocus
            initialText="draft"
          />
        </ThemeProvider>
      )
      // After the dialog around it took the focus
      await frame()
      await frame()
      expect(document.activeElement).toBe(field())
      // The caret at the end of the text it starts from
      expect(document.getSelection()?.focusOffset).toBe(5)

      leaveField()
      rerender(
        <ThemeProvider theme={theme}>
          <Composer
            {...base}
            onSend={() => undefined}
            autoFocus
            initialText="draft"
            disabled={false}
          />
        </ThemeProvider>
      )
      await frame()
      await frame()
      expect(document.activeElement).toBe(document.body)
    })

    it('puts the caret in the text for each new room, not on a render of the same room', () => {
      const room = (focusKey: string): ReactElement => (
        <ThemeProvider theme={theme}>
          <Composer {...base} onSend={() => undefined} focusKey={focusKey} />
        </ThemeProvider>
      )
      const { rerender } = render(room('!a'))
      expect(document.activeElement).toBe(field())

      leaveField()
      // The same room drawn again (a message came, the name changed)
      rerender(room('!a'))
      rerender(room('!a'))
      expect(document.activeElement).toBe(document.body)

      rerender(room('!b'))
      expect(document.activeElement).toBe(field())
    })

    it('leaves the keyboard of a touch screen down when the room changes', () => {
      window.matchMedia = jest
        .fn()
        .mockReturnValue({ ...everyMedia, matches: false })
      const { rerender } = render(
        <ThemeProvider theme={theme}>
          <Composer {...base} onSend={() => undefined} focusKey="!a" />
        </ThemeProvider>
      )
      rerender(
        <ThemeProvider theme={theme}>
          <Composer {...base} onSend={() => undefined} focusKey="!b" />
        </ThemeProvider>
      )
      expect(document.activeElement).toBe(document.body)
    })

    it('moves the caret to the end of the text when a reply starts, once per message chosen', () => {
      const answer = (text: string | null): ReactElement => (
        <ThemeProvider theme={theme}>
          <Composer
            {...base}
            onSend={() => undefined}
            context={
              text === null
                ? null
                : {
                    title: 'Replying to Pierre',
                    text,
                    cancelLabel: 'Cancel',
                    onCancel: () => undefined
                  }
            }
          />
        </ThemeProvider>
      )
      const { rerender } = render(answer(null))
      typeInto(field(), 'abc', 0)
      leaveField()

      rerender(answer('Lunch?'))
      expect(document.activeElement).toBe(field())
      expect(document.getSelection()?.focusOffset).toBe(3)

      leaveField()
      // The same reply drawn again (a new object, the same message)
      rerender(answer('Lunch?'))
      expect(document.activeElement).toBe(document.body)

      rerender(answer('Dinner?'))
      expect(document.activeElement).toBe(field())
    })

    it('inserts an emoji where the user moved the caret, not where they stopped typing', () => {
      renderComposer({
        emoji: {
          buttonLabel: 'Emoji',
          picker: onPick => (
            <button
              type="button"
              onClick={() => {
                onPick('😀')
              }}
            >
              grinning
            </button>
          )
        }
      })
      typeInto(field(), 'helloworld')
      // A click between the words: the browser moves the selection
      act(() => {
        selectIn(field(), 5, 5)
        document.dispatchEvent(new Event('selectionchange'))
      })

      fireEvent.click(screen.getByRole('button', { name: 'Emoji' }))
      fireEvent.click(screen.getByRole('button', { name: 'grinning' }))

      expect(field().textContent).toBe('hello😀world')
    })
  })
})
