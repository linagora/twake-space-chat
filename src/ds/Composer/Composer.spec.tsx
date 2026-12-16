/** @jest-environment jsdom */
import { act, fireEvent, render, screen, within } from '@testing-library/react'

import { createTheme, ThemeProvider } from '@linagora/twake-mui'

import { isolatesText } from '@/test/isolatesText'
import { asTouchScreen, keepsClearOf, restoreScreen } from '@/test/touchScreen'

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
  afterEach(restoreScreen)

  it('centres its placeholder on the text line, not on the toolbar above it', () => {
    renderComposer()
    const input = screen.getByRole('textbox', { name: 'Message' })
    expect(getComputedStyle(input).position).toBe('relative')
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

  // Alt+↑ is the previous room (Settings › Shortcuts), never the edit
  it.each([
    ['Alt', { altKey: true }],
    ['Ctrl', { ctrlKey: true }],
    ['⌘', { metaKey: true }]
  ])(
    'leaves %s+↑ in the empty field to the page: no correction of the last message',
    (_name, modifier) => {
      const onEditLast = jest.fn(() => true)
      renderComposer({ onEditLast })
      const input = screen.getByRole('textbox', { name: 'Message' })

      const notTaken = fireEvent.keyDown(input, {
        key: 'ArrowUp',
        ...modifier
      })

      expect(onEditLast).not.toHaveBeenCalled()
      expect(notTaken).toBe(true)
    }
  )

  // Clément, 2026-12-03: on a touch screen Enter keeps sending (the choice of
  // D435 stays); the key of the touch keyboard says so
  it('labels the Enter key of the touch keyboard « send »', () => {
    renderComposer()

    expect(
      screen
        .getByRole('textbox', { name: 'Message' })
        .getAttribute('enterkeyhint')
    ).toBe('send')
  })

  it('keeps clear of the home bar: it is the last thing of the screen', () => {
    renderComposer()

    expect(keepsClearOf(screen.getByTestId('composer'), 'bottom')).toBe(true)
  })

  it('still sends on Enter on a touch screen', () => {
    asTouchScreen()
    const onSend = jest.fn()
    renderComposer({ onSend })
    const input = screen.getByRole('textbox', { name: 'Message' })

    typeInto(input, 'On my way')
    fireEvent.keyDown(input, { key: 'Enter' })

    expect(onSend).toHaveBeenCalledWith('On my way', [])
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

  it('Safari: an Enter that confirms a candidate (keyCode 229, isComposing false) does not send', () => {
    const onSend = jest.fn()
    renderComposer({ onSend })
    const input = screen.getByRole('textbox', { name: 'Message' })

    typeInto(input, 'こんにちは')
    fireEvent.keyDown(input, { key: 'Enter', keyCode: 229, isComposing: false })
    expect(onSend).not.toHaveBeenCalled()

    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSend).toHaveBeenCalledTimes(1)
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
      computerDescription: 'This device • Attach photos, videos or files',
      attachMenu: {
        closeLabel: 'Close',
        searchPlaceholder: 'Type to search',
        noResultsLabel: query => `No actions found for "${query}"`
      },
      drive: {
        label: 'From Twake Drive',
        description: 'Twake Drive • Attach a file from your drive',
        onClick: openDrive
      },
      poll: {
        label: 'Poll',
        description: 'Polls • Ask a question with options',
        onClick: () => undefined
      }
    })
    const plus = screen.getByRole('button', { name: 'Attach' })
    fireEvent.click(plus)
    fireEvent.click(screen.getByTestId('composer-computer'))
    expect(pickFile).toHaveBeenCalledTimes(2)
    fireEvent.click(screen.getByRole('button', { name: 'Attach' }))
    expect(screen.getByTestId('composer-poll')).toBeTruthy()
    fireEvent.click(screen.getByTestId('composer-drive'))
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
    // Folded until « Aa » is pressed, then every format at once
    expect(screen.queryByRole('toolbar', { name: 'Formatting' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Formatting' }))
    expect(screen.getByRole('toolbar', { name: 'Formatting' })).toBeTruthy()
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
    fireEvent.click(screen.getByRole('button', { name: 'Formatting' }))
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

  // Clément, 2026-11-08 (reverses the opening of 2026-11-06): « ```test »
  // typed stays text; the card appears only when the closing « ``` » is
  // typed, holding what was between. « ``` » typed at the end of the code
  // of a card still ends it.
  describe('a code block as it is typed', () => {
    const formatting = {
      label: 'Formatting',
      labelFor: (f: string) => f,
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
    // The text before the first card: the field that was typed in
    const message = (): HTMLElement => {
      const [first] = screen.getAllByRole('textbox', { name: 'Message' })
      if (!first) throw new Error('no text field')
      return first
    }
    const code = (): HTMLTextAreaElement =>
      screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Code' })
    // One key at a time, as a person types: each one an input of its own
    const typeKeys = (field: HTMLElement, keys: string, at?: number): void => {
      let caret = at ?? field.textContent.length
      for (const key of keys) {
        const now = field.textContent
        typeInto(field, now.slice(0, caret) + key + now.slice(caret), caret + 1)
        caret += 1
      }
    }
    const typeInCard = (keys: string): void => {
      for (const key of keys) {
        fireEvent.change(code(), { target: { value: code().value + key } })
      }
    }
    // The card of the toolbar, so that ending a card is tested on its own
    const openCardFromToolbar = (): void => {
      message().focus()
      selectIn(message(), 0, 0)
      fireEvent.click(screen.getByRole('button', { name: 'Formatting' }))
      fireEvent.click(screen.getByRole('button', { name: 'code_block' }))
    }
    const frame = (): Promise<void> =>
      act(
        () =>
          new Promise<void>(resolve => {
            requestAnimationFrame(() => {
              resolve()
            })
          })
      )

    it('keeps « ```test » typed key by key as text, with no card', async () => {
      const onSend = jest.fn()
      renderComposer({ onSend, formatting })
      typeKeys(message(), '```')
      expect(codeCards()).toHaveLength(0)
      typeKeys(message(), 'test')
      await frame()

      expect(codeCards()).toHaveLength(0)
      expect(message().textContent).toBe('```test')
      expect(document.activeElement).toBe(message())
      // What was typed shows as typed: no inline code chip either
      expect(within(message()).queryByRole('code')).toBeNull()
      expect(onSend).not.toHaveBeenCalled()
    })

    it('moves the rest of the line after the caret into the text after the card, the caret before it', async () => {
      renderComposer({ formatting })
      typeInto(message(), 'see world\nbelow')
      typeKeys(message(), '```', 4)
      expect(codeCards()).toHaveLength(0)
      typeKeys(message(), 'x', 7)
      expect(codeCards()).toHaveLength(0)
      expect(message().textContent).toBe('see ```xworld\nbelow')
      typeKeys(message(), '```', 8)
      await frame()

      expect(code().value).toBe('x')
      expect(textFields().map(field => field.textContent.trimEnd())).toEqual([
        'see',
        'world\nbelow'
      ])
      const after = textFields()[1]
      expect(document.activeElement).toBe(after)
      // The caret stays where it was typed: before what followed it
      expect(textBeforeCaret(after)).toBe('')
    })

    it('makes the card when the closing third backtick comes from a dead key', async () => {
      renderComposer({ formatting })
      const field = message()
      typeKeys(field, '```')
      expect(codeCards()).toHaveLength(0)
      typeKeys(field, 'test``')
      expect(codeCards()).toHaveLength(0)
      // US International: the backtick is written when the composition ends
      fireEvent.compositionStart(field)
      field.textContent = '```test```'
      selectIn(field, 10, 10)
      fireEvent.input(field)
      fireEvent.compositionEnd(field)

      await expectOnlyCardHolding('test')
    })

    it('opens no card for a backtick typed after three others', () => {
      // A draft kept with « ``` » in it, one more backtick typed after it
      renderComposer({ formatting, initialText: '```' })
      typeKeys(message(), '`')

      expect(screen.queryByRole('textbox', { name: 'Code' })).toBeNull()
      expect(message().textContent).toBe('````')
    })

    it('keeps a pasted closed block as it is, with no empty card', () => {
      renderComposer({ formatting })
      const field = message()
      field.focus()
      selectIn(field, 0, 0)
      fireEvent.paste(field, {
        clipboardData: { getData: () => '```js\nx\n```', files: [] }
      })

      expect(screen.queryByRole('textbox', { name: 'Code' })).toBeNull()
      expect(field.textContent).toBe('```js\nx\n```')
    })

    it('ends the card at « ``` » typed at the end of its code, the caret in the text after it', async () => {
      renderComposer({ formatting })
      openCardFromToolbar()
      await frame()
      typeInCard('code```')
      await frame()

      expect(code().value).toBe('code')
      const active = document.activeElement
      expect(active?.getAttribute('aria-label')).toBe('Message')
      expect(
        screen
          .getByTestId('composer-code-card')
          .compareDocumentPosition(active as Node) &
          Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy()
    })

    it('sends « ```code``` » typed in one go as a fenced block, what follows after it', async () => {
      const onSend = jest.fn()
      renderComposer({ onSend, formatting })
      typeKeys(message(), '```')
      expect(codeCards()).toHaveLength(0)
      typeKeys(message(), 'code')
      expect(codeCards()).toHaveLength(0)
      typeKeys(message(), '```')
      await frame()
      const after = document.activeElement as HTMLElement
      typeKeys(after, 'done')
      fireEvent.keyDown(after, { key: 'Enter' })

      expect(onSend).toHaveBeenCalledWith('```\ncode\n```\ndone', [])
    })

    it('keeps « ``` » typed inside the code, not at its end, as code', async () => {
      renderComposer({ formatting })
      openCardFromToolbar()
      await frame()
      typeInCard('ab')
      fireEvent.change(code(), {
        target: { value: 'a```b', selectionStart: 4, selectionEnd: 4 }
      })

      expect(code().value).toBe('a```b')
      expect(document.activeElement).toBe(code())
    })

    // Clément, 2026-11-07: « ```test``` » typed must give a card holding
    // « test », never inline chips, a card under the raw text, or a stray
    // backtick; since 2026-11-08 the card appears at the closing « ``` »
    // only. He types on macOS « U.S. International – PC », where the
    // backtick is a dead key: a composition.
    //
    // The order Chrome dispatches, modelled by `compose`:
    // - the dead key starts a composition, its accent shows at once as
    //   marked text: an input still composing;
    // - the next key commits it, alone (a space, Enter, a second backtick
    //   writes « `` ») or with that key when it does not combine with it
    //   (« `t »), by one more input still composing, then compositionend;
    //   Chrome sends no input after it: « Chrome dispatches input before
    //   compositionend whose isComposing is true »
    //   (https://bugzilla.mozilla.org/show_bug.cgi?id=1910865#c3), the
    //   order start, update, end of
    //   https://w3c.github.io/uievents/#events-composition-event-order;
    //   on a Mac dead keys are compositions in every browser
    //   (https://lists.w3.org/Archives/Public/public-editing-tf/2016Jan/0030.html).
    // - « `t » in one chunk and Enter swallowed by the commit are the layout
    //   as Clément describes it, not checked on a real Mac here.
    const compose = async (
      field: HTMLElement,
      pending: string,
      committed: string,
      key: string,
      // Where the composition starts: the end of the field by default
      at?: number
    ): Promise<void> => {
      const now =
        field instanceof HTMLTextAreaElement ? field.value : field.textContent
      const before = now.slice(0, at ?? now.length)
      const rest = now.slice(at ?? now.length)
      const write = (chunk: string): void => {
        const caret = before.length + chunk.length
        const value = before + chunk + rest
        const init = {
          isComposing: true,
          inputType: 'insertCompositionText',
          data: chunk
        }
        if (field instanceof HTMLTextAreaElement) {
          fireEvent.input(field, {
            target: {
              value,
              selectionStart: caret,
              selectionEnd: caret
            },
            ...init
          })
        } else {
          field.textContent = value
          selectIn(field, caret, caret)
          fireEvent.input(field, init)
        }
      }
      fireEvent.keyDown(field, { key: 'Dead', code: 'Backquote' })
      fireEvent.compositionStart(field, { data: '' })
      fireEvent.compositionUpdate(field, { data: pending })
      write(pending)
      fireEvent.keyUp(field, { key: 'Dead', code: 'Backquote' })
      // The accent stays marked longer than a frame: a person types
      await frame()
      fireEvent.keyDown(field, { key, isComposing: true, keyCode: 229 })
      fireEvent.compositionUpdate(field, { data: committed })
      write(committed)
      fireEvent.compositionEnd(field, { data: committed })
      fireEvent.keyUp(field, { key })
      await frame()
    }
    // « ``` » on US International: two backticks written at once by one
    // composition, the third left marked, committed by `key`
    const deadFence = async (
      field: HTMLElement,
      third: string,
      key: string
    ): Promise<void> => {
      await compose(field, '`', '``', '`')
      await compose(field, '`', third, key)
    }
    const codeCards = (): HTMLElement[] =>
      screen.queryAllByRole('textbox', { name: 'Code' })
    const textFields = (): HTMLElement[] =>
      screen.getAllByRole('textbox', { name: 'Message' })
    // One card holding exactly `text`, no backtick left in the text, the
    // caret in the text after the card
    const expectOnlyCardHolding = async (text: string): Promise<void> => {
      await frame()
      expect(codeCards()).toHaveLength(1)
      expect(code().value).toBe(text)
      expect(textFields().map(field => field.textContent)).not.toContainEqual(
        expect.stringContaining('`')
      )
      const active = document.activeElement
      expect(active?.getAttribute('aria-label')).toBe('Message')
      expect(
        screen
          .getByTestId('composer-code-card')
          .compareDocumentPosition(active as Node) &
          Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy()
    }
    const sendFromTextAfter = (): void => {
      fireEvent.keyDown(document.activeElement as HTMLElement, {
        key: 'Enter'
      })
    }

    // Where the caret is in `field`: the text before it
    const textBeforeCaret = (field: HTMLElement | undefined): string => {
      const selection = document.getSelection()
      if (!field || !selection?.focusNode) throw new Error('no caret')
      const before = document.createRange()
      before.setStart(field, 0)
      before.setEnd(selection.focusNode, selection.focusOffset)
      return before.toString()
    }

    it('gives one card holding « test » for « ```test``` » typed key by key, the caret after it', async () => {
      renderComposer({ formatting })
      typeKeys(message(), '```')
      expect(codeCards()).toHaveLength(0)
      typeKeys(message(), 'test``')
      expect(codeCards()).toHaveLength(0)
      typeKeys(message(), '`')

      await expectOnlyCardHolding('test')
    })

    it('sends « ```test``` » typed then Enter as a fenced block of « test », with no card left over', async () => {
      const onSend = jest.fn()
      renderComposer({ onSend, formatting })
      typeKeys(message(), '```')
      expect(codeCards()).toHaveLength(0)
      typeKeys(message(), 'test')
      expect(codeCards()).toHaveLength(0)
      typeKeys(message(), '```')
      await expectOnlyCardHolding('test')
      sendFromTextAfter()

      expect(onSend).toHaveBeenCalledTimes(1)
      expect(onSend).toHaveBeenCalledWith('```\ntest\n```', [])
      expect(codeCards()).toHaveLength(0)
    })

    it('keeps « ``` » of a dead key committed alone by a space as text, then makes the card at the close', async () => {
      const onSend = jest.fn()
      renderComposer({ onSend, formatting })
      // « `` » by one composition, the third marked, then a space: « ` »
      await deadFence(message(), '`', ' ')
      expect(codeCards()).toHaveLength(0)
      expect(message().textContent).toBe('```')
      typeKeys(message(), 'test```')

      await expectOnlyCardHolding('test')
      sendFromTextAfter()
      expect(onSend).toHaveBeenCalledWith('```\ntest\n```', [])
    })

    it('keeps « ```t » of a dead key committed by the letter as text, then makes the card of « test »', async () => {
      const onSend = jest.fn()
      renderComposer({ onSend, formatting })
      await deadFence(message(), '`t', 't')
      expect(codeCards()).toHaveLength(0)
      expect(message().textContent).toBe('```t')
      typeKeys(message(), 'est```')

      await expectOnlyCardHolding('test')
      sendFromTextAfter()
      expect(onSend).toHaveBeenCalledWith('```\ntest\n```', [])
    })

    it('makes the card when « `` » written at once by one composition is the end of the closing « ``` »', async () => {
      const onSend = jest.fn()
      renderComposer({ onSend, formatting })
      // « ` » then a space writes one backtick; « `` » then writes two more
      await compose(message(), '`', '`', ' ')
      await compose(message(), '`', '``', '`')
      expect(codeCards()).toHaveLength(0)
      typeKeys(message(), 'test')
      expect(message().textContent).toBe('```test')
      await compose(message(), '`', '`', ' ')
      await compose(message(), '`', '``', '`')

      await expectOnlyCardHolding('test')
      sendFromTextAfter()
      expect(onSend).toHaveBeenCalledWith('```\ntest\n```', [])
    })

    it('makes the card when the closing third backtick is a dead key committed alone by a space', async () => {
      const onSend = jest.fn()
      renderComposer({ onSend, formatting })
      await deadFence(message(), '`', ' ')
      expect(codeCards()).toHaveLength(0)
      typeKeys(message(), 'test')
      expect(codeCards()).toHaveLength(0)
      await deadFence(message(), '`', ' ')

      await expectOnlyCardHolding('test')
      sendFromTextAfter()
      expect(onSend).toHaveBeenCalledWith('```\ntest\n```', [])
    })

    it('makes the card when Enter commits the closing third backtick, and sends on the next Enter', async () => {
      const onSend = jest.fn()
      renderComposer({ onSend, formatting })
      await deadFence(message(), '`', ' ')
      expect(codeCards()).toHaveLength(0)
      typeKeys(message(), 'test')
      expect(codeCards()).toHaveLength(0)
      // The Enter that commits the accent belongs to the composition
      await deadFence(message(), '`', 'Enter')

      expect(onSend).not.toHaveBeenCalled()
      await expectOnlyCardHolding('test')
      sendFromTextAfter()
      expect(onSend).toHaveBeenCalledTimes(1)
      expect(onSend).toHaveBeenCalledWith('```\ntest\n```', [])
    })

    it('makes the card when a letter commits the closing third backtick, the letter in the text after it, the caret after the letter', async () => {
      const onSend = jest.fn()
      renderComposer({ onSend, formatting })
      await deadFence(message(), '`', ' ')
      expect(codeCards()).toHaveLength(0)
      typeKeys(message(), 'test')
      expect(codeCards()).toHaveLength(0)
      // « `x »: the closing backtick and the next letter in one chunk. The
      // commit lands where the composition began, as `compose` models it;
      // a page that rewrites the field while the accent is still marked
      // leaves it to the browser (Chrome 10 kept the composition,
      // https://lists.w3.org/Archives/Public/public-webapps/2011JanMar/0716.html;
      // Chrome interrupts the IME, https://bugzilla.mozilla.org/show_bug.cgi?id=1170603)
      await deadFence(message(), '`x', 'x')

      await expectOnlyCardHolding('test')
      const after = document.activeElement as HTMLElement
      expect(after.textContent).toBe('x')
      expect(textBeforeCaret(after)).toBe('x')
      sendFromTextAfter()
      expect(onSend).toHaveBeenCalledWith('```\ntest\n```\nx', [])
    })

    it('gives a card of « test » for « ```test``` » typed as Clément types it, on US International', async () => {
      const onSend = jest.fn()
      renderComposer({ onSend, formatting })
      // As he types « ```test``` »: the third backtick taken by « t »
      await deadFence(message(), '`t', 't')
      expect(codeCards()).toHaveLength(0)
      typeKeys(message(), 'est')
      expect(codeCards()).toHaveLength(0)
      expect(message().textContent).toBe('```test')
      await deadFence(message(), '`', ' ')

      await expectOnlyCardHolding('test')
      sendFromTextAfter()
      expect(onSend).toHaveBeenCalledWith('```\ntest\n```', [])
    })

    it('keeps the text before « ```test``` » typed on its line as text, and sends both', async () => {
      const onSend = jest.fn()
      renderComposer({ onSend, formatting })
      typeKeys(message(), 'see ```')
      expect(codeCards()).toHaveLength(0)
      typeKeys(message(), 'test')
      expect(codeCards()).toHaveLength(0)
      typeKeys(message(), '```')

      await expectOnlyCardHolding('test')
      expect(message().textContent.trimEnd()).toBe('see')
      sendFromTextAfter()
      // The space before the fence is no part of the need
      expect(onSend).toHaveBeenCalledTimes(1)
      const [[sent]] = onSend.mock.calls as [[string]]
      expect(sent.replace(/ \n/g, '\n')).toBe('see\n```\ntest\n```')
    })

    it('keeps the text before « see ```test``` » typed with dead keys as text', async () => {
      renderComposer({ formatting })
      typeKeys(message(), 'see ')
      await deadFence(message(), '`t', 't')
      expect(codeCards()).toHaveLength(0)
      typeKeys(message(), 'est')
      expect(codeCards()).toHaveLength(0)
      expect(message().textContent).toBe('see ```test')
      await deadFence(message(), '`', ' ')

      await expectOnlyCardHolding('test')
      expect(message().textContent.trimEnd()).toBe('see')
    })

    it('makes the card of « ```test``` » typed after a line break, the line above staying text', async () => {
      const onSend = jest.fn()
      renderComposer({ onSend, formatting })
      // The new line of Shift+Enter, as the field writes it
      typeInto(message(), 'see\n')
      typeKeys(message(), '```')
      expect(codeCards()).toHaveLength(0)
      typeKeys(message(), 'test')
      expect(codeCards()).toHaveLength(0)
      typeKeys(message(), '```')

      await expectOnlyCardHolding('test')
      expect(message().textContent.trimEnd()).toBe('see')
      sendFromTextAfter()
      expect(onSend).toHaveBeenCalledWith('see\n```\ntest\n```', [])
    })

    it('makes no card when « `` » written at once closes « ```code`` » with four backticks', async () => {
      renderComposer({ formatting })
      typeKeys(message(), '```')
      expect(codeCards()).toHaveLength(0)
      typeKeys(message(), 'code``')
      await compose(message(), '`', '``', '`')

      expect(codeCards()).toHaveLength(0)
      expect(message().textContent).toBe('```code````')
    })

    it('makes the card when « `` » written at once closes « ```test` » on a line above another, that line after the card', async () => {
      renderComposer({ formatting })
      typeInto(message(), '\nnext', 0)
      typeKeys(message(), '```', 0)
      expect(codeCards()).toHaveLength(0)
      typeKeys(message(), 'test`', 3)
      await compose(message(), '`', '``', '`', 8)

      await expectOnlyCardHolding('test')
      expect((document.activeElement as HTMLElement).textContent.trim()).toBe(
        'next'
      )
    })

    // Review of #1107: a key writes one character, a dead key at most two
    // (« `` », « `x »); more at once is a paste, never a typed fence
    it('makes no card when « ``` » comes in one input after « ```code »', async () => {
      renderComposer({ formatting })
      typeKeys(message(), '```')
      expect(codeCards()).toHaveLength(0)
      typeKeys(message(), 'code')
      typeInto(message(), '```code```')
      await frame()

      expect(codeCards()).toHaveLength(0)
      expect(message().textContent).toBe('```code```')
    })

    it('keeps the card when « ``` » comes in one input at the end of its code', async () => {
      renderComposer({ formatting })
      openCardFromToolbar()
      await frame()
      typeInCard('code')
      fireEvent.change(code(), { target: { value: 'code```' } })
      await frame()

      expect(codeCards()).toHaveLength(1)
      expect(code().value).toBe('code```')
      expect(document.activeElement).toBe(code())
    })

    // Review of #1107: a fence closed earlier on the line opens nothing
    it('makes no card when « ``` » is typed after « ```a``` » on its line', async () => {
      renderComposer({ formatting })
      // A draft or a paste: opens nothing
      typeInto(message(), '```a```')
      typeKeys(message(), ' ```')
      await frame()

      expect(codeCards()).toHaveLength(0)
      expect(message().textContent).toBe('```a``` ```')
    })

    it('closes the open fence after « ```a``` » on its line: « ```a``` ```b``` » gives a card « b »', async () => {
      renderComposer({ formatting })
      typeInto(message(), '```a``` ```b')
      expect(codeCards()).toHaveLength(0)
      typeKeys(message(), '```')
      await frame()

      expect(codeCards()).toHaveLength(1)
      expect(code().value).toBe('b')
      expect(message().textContent.trimEnd()).toBe('```a```')
      const active = document.activeElement
      expect(active?.getAttribute('aria-label')).toBe('Message')
      expect(
        screen
          .getByTestId('composer-code-card')
          .compareDocumentPosition(active as Node) &
          Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy()
    })

    it('puts the letter that commits a dead closing backtick before the next line, the caret after the letter', async () => {
      renderComposer({ formatting })
      typeInto(message(), '\nnext', 0)
      typeKeys(message(), '```', 0)
      expect(codeCards()).toHaveLength(0)
      typeKeys(message(), 'test``', 3)
      await compose(message(), '`', '`x', 'x', 9)

      await expectOnlyCardHolding('test')
      const after = document.activeElement as HTMLElement
      expect(after.textContent).toBe('x\nnext')
      expect(textBeforeCaret(after)).toBe('x')
    })

    it('keeps a pasted « ```code``` » on one line as it is, with no card', () => {
      renderComposer({ formatting })
      const field = message()
      field.focus()
      selectIn(field, 0, 0)
      fireEvent.paste(field, {
        clipboardData: { getData: () => '```code```', files: [] }
      })

      expect(codeCards()).toHaveLength(0)
      expect(field.textContent).toBe('```code```')
    })

    it('leaves the card by ↓ at the end of its code for the start of the text after it', async () => {
      renderComposer({
        formatting,
        initialText: 'see\n```\ncode\n```\nafter'
      })
      const card = code()
      card.focus()
      card.setSelectionRange(4, 4)
      fireEvent.keyDown(card, { key: 'ArrowDown' })
      await frame()

      const after = textFields()[1]
      expect(document.activeElement).toBe(after)
      expect(textBeforeCaret(after)).toBe('')
    })

    it('stays in the card on ↑ from a line of its code below the first', async () => {
      renderComposer({
        formatting,
        initialText: 'see\n```\nline 1\nline 2\n```\nafter'
      })
      const card = code()
      card.focus()
      card.setSelectionRange(13, 13)
      fireEvent.keyDown(card, { key: 'ArrowUp' })
      await frame()

      expect(document.activeElement).toBe(card)
    })

    // Alt+↑/↓ move between rooms (Settings › Shortcuts), the caret stays
    it('stays in the card on Alt+↓ at the end of its code, and leaves the key to the page', async () => {
      renderComposer({
        formatting,
        initialText: 'see\n```\ncode\n```\nafter'
      })
      const card = code()
      card.focus()
      card.setSelectionRange(4, 4)
      const notTaken = fireEvent.keyDown(card, {
        key: 'ArrowDown',
        altKey: true
      })
      await frame()

      expect(document.activeElement).toBe(card)
      expect(notTaken).toBe(true)
    })

    it('stays in the card on Alt+↑ at the start of its code, and leaves the key to the page', async () => {
      renderComposer({
        formatting,
        initialText: 'see\n```\ncode\n```\nafter'
      })
      const card = code()
      card.focus()
      card.setSelectionRange(0, 0)
      const notTaken = fireEvent.keyDown(card, {
        key: 'ArrowUp',
        altKey: true
      })
      await frame()

      expect(document.activeElement).toBe(card)
      expect(notTaken).toBe(true)
    })

    it('still ends a card at « ``` » typed after a composition in it lost the focus before it ended', async () => {
      renderComposer({ formatting })
      openCardFromToolbar()
      await frame()
      typeInCard('test')
      // A dead backtick still marked, then the focus goes elsewhere: a
      // browser may never send its compositionend
      fireEvent.compositionStart(code(), { data: '' })
      fireEvent.input(code(), {
        target: { value: 'test`' },
        isComposing: true,
        inputType: 'insertCompositionText',
        data: '`'
      })
      code().blur()
      // Back in the card: the stray backtick taken off, « ``` » typed
      code().focus()
      fireEvent.change(code(), { target: { value: 'test' } })
      typeInCard('```')

      await expectOnlyCardHolding('test')
    })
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

  // Report of 2026-11-06: after « @ », the arrows move the highlighted
  // person out of sight, the list does not follow
  describe('a long list of people after « @ »', () => {
    const people = ['Ada', 'Bob', 'Carol', 'Dana', 'Eve', 'Fay', 'Gus']
    const mentions: ComposerTrigger = {
      kind: 'mention',
      label: 'People',
      find: (text, caret) => {
        const match = /(?:^|\s)@(\w*)$/.exec(text.slice(0, caret))
        if (!match) return null
        const query = match[1] ?? ''
        return { start: caret - query.length - 1, query }
      },
      suggest: () =>
        people.map(name => ({ id: `@${name.toLowerCase()}:x`, label: name }))
    }
    let scrolled: jest.Mock<undefined, [ScrollIntoViewOptions?]>
    beforeEach(() => {
      // jsdom has no scrollIntoView: the browser brings the element in view
      scrolled = jest.fn((_options?: ScrollIntoViewOptions) => undefined)
      Element.prototype.scrollIntoView = scrolled
    })
    afterEach(() => {
      delete (Element.prototype as Partial<Element>).scrollIntoView
    })
    const openList = (): HTMLElement => {
      renderComposer({ triggers: [mentions] })
      const input = screen.getByRole('textbox', { name: 'Message' })
      typeInto(input, '@')
      expect(screen.getAllByRole('option')).toHaveLength(people.length)
      scrolled.mockClear()
      return input
    }
    const selected = (): HTMLElement => {
      const option = screen
        .getAllByRole('option')
        .find(each => each.getAttribute('aria-selected') === 'true')
      if (!option) throw new Error('no highlighted option')
      return option
    }
    // The last scroll brought the highlighted row in, as little as it could
    const expectHighlightedBroughtIntoView = (): void => {
      expect(scrolled.mock.contexts.at(-1)).toBe(selected())
      expect(scrolled.mock.calls.at(-1)?.[0]).toMatchObject({
        block: 'nearest'
      })
    }

    it('brings the person highlighted by ↓ into view, moving the list as little as it can', () => {
      const input = openList()
      for (let step = 0; step < 4; step += 1) {
        fireEvent.keyDown(input, { key: 'ArrowDown' })
      }
      expect(selected().textContent).toBe('Eve')
      expectHighlightedBroughtIntoView()
    })

    // Alt+↑/↓ move between rooms (Settings › Shortcuts), not in the list
    it('keeps the highlighted person on Alt+↓ and Alt+↑, and leaves the keys to the page', () => {
      const input = openList()

      const downNotTaken = fireEvent.keyDown(input, {
        key: 'ArrowDown',
        altKey: true
      })
      const upNotTaken = fireEvent.keyDown(input, {
        key: 'ArrowUp',
        altKey: true
      })

      expect(selected().textContent).toBe('Ada')
      expect(downNotTaken).toBe(true)
      expect(upNotTaken).toBe(true)
    })

    it('brings the person highlighted by ↑ into view, the last one too once ↑ wraps around', () => {
      const input = openList()
      // From the first person, ↑ goes round to the last one
      fireEvent.keyDown(input, { key: 'ArrowUp' })
      expect(selected().textContent).toBe('Gus')
      expectHighlightedBroughtIntoView()

      for (let step = 0; step < 5; step += 1) {
        fireEvent.keyDown(input, { key: 'ArrowUp' })
      }
      expect(selected().textContent).toBe('Bob')
      expectHighlightedBroughtIntoView()
    })

    it('scrolls inside its own box instead of growing past the screen', () => {
      openList()
      const list = getComputedStyle(
        screen.getByRole('listbox', { name: 'People' })
      )
      expect(['auto', 'scroll']).toContain(list.overflowY)
      expect(['', 'none']).not.toContain(list.maxHeight)
    })

    // Report of 2026-11-09: a dialog around the composer cut the list. Rule
    // of the product owner: no popup is cut by the layout that shows it
    it('shows outside the box that holds the composer, so that no box around it cuts the list', () => {
      render(
        <ThemeProvider theme={theme}>
          <div data-testid="clipping-box" style={{ overflow: 'hidden' }}>
            <Composer
              placeholder="Message"
              attachLabel="Attach"
              sendLabel="Send"
              triggers={[mentions]}
              onSend={() => undefined}
            />
          </div>
        </ThemeProvider>
      )
      const input = screen.getByRole('textbox', { name: 'Message' })
      typeInto(input, '@')

      const list = screen.getByRole('listbox', { name: 'People' })
      expect(screen.getByTestId('clipping-box').contains(list)).toBe(false)
      expect(input.getAttribute('aria-controls')).toBe(list.id)
    })

    it('draws the highlighted person apart from the others', () => {
      openList()
      const [first, second] = screen.getAllByRole('option')
      if (!first || !second) throw new Error('fewer than two people')
      expect(getComputedStyle(first).backgroundColor).not.toBe(
        getComputedStyle(second).backgroundColor
      )
    })

    // While replying, Escape first closes the list alone; the next one
    // cancels the reply, as it did before
    it('keeps the reply on the Escape that closes the list, and cancels it on the next one', () => {
      const onCancel = jest.fn()
      renderComposer({
        triggers: [mentions],
        context: {
          title: 'Replying to Ada',
          text: 'See you at noon',
          cancelLabel: 'Cancel reply',
          onCancel
        }
      })
      const input = screen.getByRole('textbox', { name: 'Message' })
      typeInto(input, '@')
      expect(screen.getByRole('listbox', { name: 'People' })).toBeTruthy()

      fireEvent.keyDown(input, { key: 'Escape' })
      expect(screen.queryByRole('listbox')).toBeNull()
      expect(onCancel).not.toHaveBeenCalled()
      expect(screen.getByText('Replying to Ada')).toBeTruthy()

      fireEvent.keyDown(input, { key: 'Escape' })
      expect(onCancel).toHaveBeenCalledTimes(1)
    })
  })

  // Report of 2026-11-09: a name picked after « @ » looked like plain text
  // in the field, while once sent it is a link. It shows marked, as sent
  describe('a name picked after « @ » or « # », marked as it will be linked', () => {
    // Stands for the rule of the send (the domain, which ds may not import):
    // a whole name, longest first, in one group
    const wholeNames = (names: readonly string[]): RegExp | null =>
      names.length === 0
        ? null
        : new RegExp(
            `(?<![\\p{L}\\p{N}_])(${[...names]
              .sort((a, b) => b.length - a.length)
              .map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
              .join('|')})(?![\\p{L}\\p{N}_])`,
            'gu'
          )
    const ada = { id: '@ada:x', label: 'Ada' }
    const mentions: ComposerTrigger = {
      kind: 'mention',
      label: 'People',
      find: (text, caret) => {
        const match = /(?:^|\s)@(\w*)$/.exec(text.slice(0, caret))
        if (!match) return null
        const query = match[1] ?? ''
        return { start: caret - query.length - 1, query }
      },
      suggest: query =>
        [
          ada,
          { id: '@bob:x', label: 'Bob' },
          // The list shows the user's own name for him, the text his own
          { id: '@zed:x', label: 'Zed (my boss)', insert: 'Zed Smith ' }
        ].filter(each => each.label.toLowerCase().startsWith(query))
    }
    const rooms: ComposerTrigger = {
      kind: 'room',
      label: 'Rooms',
      find: (text, caret) => {
        const match = /(?:^|\s)#(\w*)$/.exec(text.slice(0, caret))
        if (!match) return null
        const query = match[1] ?? ''
        return { start: caret - query.length - 1, query }
      },
      suggest: () => [
        { id: '#general:x', label: 'General', insert: '#general:x ' }
      ]
    }
    const triggers = [mentions, rooms]
    const field = (): HTMLElement =>
      screen.getByRole('textbox', { name: 'Message' })
    // Types up to the caret, then takes the first person offered
    const pick = (typed: string): void => {
      typeInto(field(), typed)
      fireEvent.keyDown(field(), { key: 'Enter' })
    }
    const marks = (): string[] =>
      [...field().querySelectorAll('[data-mention]')].map(
        mark => mark.textContent
      )
    // The point of the page at an offset of the text, a mark crossed or not
    const pointAt = (offset: number): [Node, number] => {
      const walker = document.createTreeWalker(field(), NodeFilter.SHOW_TEXT)
      let rest = offset
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const length = (node as Text).length
        if (rest <= length) return [node, rest]
        rest -= length
      }
      throw new Error(`no offset ${String(offset)} in the field`)
    }
    // The caret moved by the user (an arrow, a click), the text unchanged
    const selectAt = (start: number, end = start): void => {
      const [startNode, startOffset] = pointAt(start)
      const [endNode, endOffset] = pointAt(end)
      document
        .getSelection()
        ?.setBaseAndExtent(startNode, startOffset, endNode, endOffset)
      fireEvent(document, new Event('selectionchange'))
    }
    const textBeforeCaret = (): string => {
      const selection = document.getSelection()
      if (!selection?.focusNode) throw new Error('no caret')
      const before = document.createRange()
      before.setStart(field(), 0)
      before.setEnd(selection.focusNode, selection.focusOffset)
      return before.toString()
    }
    const frame = (): Promise<void> =>
      act(
        () =>
          new Promise<void>(resolve => {
            requestAnimationFrame(() => {
              resolve()
            })
          })
      )
    /** False when the composer kept the browser from erasing. */
    const backspace = (): boolean =>
      fireEvent.keyDown(field(), { key: 'Backspace' })

    it('marks the name picked after « @ » in the field', () => {
      renderComposer({ triggers, mentionPattern: wholeNames })
      pick('Hi @ad')

      expect(field().textContent).toBe('Hi Ada ')
      expect(marks()).toEqual(['Ada'])
    })

    it('marks what the pick wrote in the text, not the name shown in the list', () => {
      renderComposer({ triggers, mentionPattern: wholeNames })
      pick('@ze')

      expect(field().textContent).toBe('Zed Smith ')
      expect(marks()).toEqual(['Zed Smith'])
    })

    it('marks the room picked after « # »', () => {
      renderComposer({ triggers, mentionPattern: wholeNames })
      pick('see #ge')

      expect(field().textContent).toBe('see #general:x ')
      expect(marks()).toEqual(['#general:x'])
    })

    it('marks every copy of a picked name, and no name never picked', () => {
      renderComposer({ triggers, mentionPattern: wholeNames })
      pick('Hi @ad')
      typeInto(field(), 'Hi Ada, Bob and Ada ')

      expect(marks()).toEqual(['Ada', 'Ada'])
    })

    it('unmarks a picked name once one of its letters changes', () => {
      renderComposer({ triggers, mentionPattern: wholeNames })
      pick('Hi @ad')
      expect(marks()).toEqual(['Ada'])

      typeInto(field(), 'Hi Adx ')
      expect(marks()).toEqual([])
    })

    it('marks a name picked in the draft it opens with', () => {
      renderComposer({
        triggers,
        mentionPattern: wholeNames,
        initialText: 'Hi Ada ',
        initialPicked: [ada]
      })

      expect(marks()).toEqual(['Ada'])
    })

    it('marks nothing without the rule of the send', () => {
      renderComposer({ triggers })
      pick('Hi @ad')

      expect(field().textContent).toBe('Hi Ada ')
      expect(marks()).toEqual([])
    })

    it('erases a marked name whole on Backspace at its end, and forgets the pick', async () => {
      const onSend = jest.fn()
      const onPickedChange = jest.fn()
      renderComposer({
        triggers,
        mentionPattern: wholeNames,
        onSend,
        onPickedChange
      })
      pick('Hi @ad')
      selectAt('Hi Ada'.length)

      expect(backspace()).toBe(false)
      expect(field().textContent).toBe('Hi  ')
      expect(marks()).toEqual([])
      await frame()
      expect(textBeforeCaret()).toBe('Hi ')
      expect(onPickedChange).toHaveBeenLastCalledWith([])

      fireEvent.keyDown(field(), { key: 'Enter' })
      expect(onSend).toHaveBeenCalledTimes(1)
      expect(onSend).toHaveBeenCalledWith(expect.any(String), [])
    })

    it('keeps the pick when another copy of the erased name is still there', () => {
      const onSend = jest.fn()
      renderComposer({ triggers, mentionPattern: wholeNames, onSend })
      pick('@ad')
      pick('Ada @ad')
      expect(field().textContent).toBe('Ada Ada ')
      selectAt('Ada Ada'.length)

      expect(backspace()).toBe(false)
      expect(field().textContent).toBe('Ada  ')
      expect(marks()).toEqual(['Ada'])

      fireEvent.keyDown(field(), { key: 'Enter' })
      expect(onSend).toHaveBeenCalledWith(
        expect.any(String),
        expect.arrayContaining([expect.objectContaining({ id: '@ada:x' })])
      )
    })

    it('leaves Backspace to the browser anywhere but right at the end of a marked name', () => {
      renderComposer({ triggers, mentionPattern: wholeNames })
      // A name typed by hand is no mention
      typeInto(field(), 'Bob ', 'Bob'.length)
      expect(backspace()).toBe(true)
      expect(field().textContent).toBe('Bob ')

      pick('Hi @ad')
      // After the space, in the name, or with a selection: as before
      for (const [start, end] of [
        [7, 7],
        [4, 4],
        [4, 6],
        [3, 6]
      ] as const) {
        selectAt(start, end)
        expect(backspace()).toBe(true)
        expect(field().textContent).toBe('Hi Ada ')
      }
      // Inside inline code the picked name is no mention
      typeInto(field(), '`Ada` ok', '`Ada'.length)
      expect(backspace()).toBe(true)
      expect(field().textContent).toBe('`Ada` ok')

      typeInto(field(), 'Hi Ada ')
      selectAt('Hi Ada'.length)
      expect(backspace()).toBe(false)
      expect(field().textContent).toBe('Hi  ')
    })

    it('leaves another key than Backspace at the end of a marked name to the browser', () => {
      renderComposer({ triggers, mentionPattern: wholeNames })
      pick('Hi @ad')
      selectAt('Hi Ada'.length)

      expect(fireEvent.keyDown(field(), { key: 'Delete' })).toBe(true)
      expect(field().textContent).toBe('Hi Ada ')
      expect(marks()).toEqual(['Ada'])
    })

    it.each(['altKey', 'ctrlKey', 'metaKey', 'shiftKey'])(
      'leaves Backspace with %s at the end of a marked name to the browser',
      modifier => {
        renderComposer({ triggers, mentionPattern: wholeNames })
        pick('Hi @ad')
        selectAt('Hi Ada'.length)

        expect(
          fireEvent.keyDown(field(), { key: 'Backspace', [modifier]: true })
        ).toBe(true)
        expect(field().textContent).toBe('Hi Ada ')
        expect(marks()).toEqual(['Ada'])
      }
    )
  })

  it('unfolds the Scribe from its icon, and replaces the text with its answer', async () => {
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
    expect(screen.queryByRole('group', { name: 'Scribe options' })).toBeNull()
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

      // The expanded composer: the field has the focus
      fireEvent.focus(screen.getByRole('textbox', { name: 'Message' }))
      const toggle = await screen.findByRole('button', { name: 'Scribe' })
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
})

// Emil skills audit (break-ui, report E #4), asked by Clément, 2026-11-09:
// Arabic typed in the composer is written right to left, its caret and its
// selection where the words are; the reply above it keeps its order (D632).
describe('Composer, text written right to left', () => {
  const ARABIC = 'مرحبا بالجميع! الاجتماع في 10:30'
  // A media query matching nothing, whatever an earlier test left on window
  const matchMedia = window.matchMedia
  beforeEach(() => {
    window.matchMedia = jest
      .fn()
      .mockReturnValue({ ...everyMedia, matches: false })
  })
  afterEach(() => {
    window.matchMedia = matchMedia
  })

  it('the field takes its direction from what is typed in it', () => {
    renderComposer()
    const input = screen.getByRole('textbox', { name: 'Message' })
    typeInto(input, ARABIC)

    expect(input.getAttribute('dir')).toBe('auto')
  })

  it('the message replied to keeps its author and its words in their order', () => {
    renderComposer({
      context: {
        title: 'שלום כהן',
        text: ARABIC,
        cancelLabel: 'Cancel',
        onCancel: () => undefined
      }
    })

    expect(screen.getByText(ARABIC)).toBeTruthy()
    expect(isolatesText('שלום כהן')).toBe(true)
    expect(isolatesText(ARABIC)).toBe(true)
  })
})

describe('Composer, Enter and the IME in the list of suggestions', () => {
  const mentions: ComposerTrigger = {
    kind: 'mention',
    label: 'People',
    find: (text, caret) => {
      const match = /(?:^|\s)@(\w*)$/.exec(text.slice(0, caret))
      if (!match) return null
      const query = match[1] ?? ''
      return { start: caret - query.length - 1, query }
    },
    suggest: () => [{ id: '@ada:x', label: 'Ada' }],
    onPicked: (suggestion: { id: string }) => {
      mockPicked(suggestion.id)
    }
  }
  const mockPicked = jest.fn()
  const open = (onSend = jest.fn()): HTMLElement => {
    mockPicked.mockReset()
    renderComposer({ triggers: [mentions], onSend })
    const input = screen.getByRole('textbox', { name: 'Message' })
    typeInto(input, '@')
    expect(screen.getAllByRole('option')).toHaveLength(1)
    return input
  }

  it('Enter picks the suggestion', () => {
    const input = open()
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(mockPicked).toHaveBeenCalledTimes(1)
  })

  it('Tab picks the suggestion', () => {
    const input = open()
    fireEvent.keyDown(input, { key: 'Tab' })
    expect(mockPicked).toHaveBeenCalledTimes(1)
  })

  it('an Enter that confirms a candidate (isComposing) picks nothing', () => {
    const input = open()
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
    expect(mockPicked).not.toHaveBeenCalled()
  })

  it('Safari: an Enter that confirms a candidate (keyCode 229, isComposing false) picks nothing and sends nothing', () => {
    const onSend = jest.fn()
    const input = open(onSend)
    fireEvent.keyDown(input, { key: 'Enter', keyCode: 229, isComposing: false })
    expect(mockPicked).not.toHaveBeenCalled()
    expect(onSend).not.toHaveBeenCalled()
  })
})

// ⌘Z after a paste (reported 2026-11-18): the field writes the page again on
// a paste, which empties the undo of the browser, so ⌘Z did nothing
describe('Composer undo after a paste', () => {
  const matchMedia = window.matchMedia
  beforeEach(() => {
    window.matchMedia = jest.fn().mockReturnValue(everyMedia)
  })
  afterEach(() => {
    window.matchMedia = matchMedia
  })
  const field = (): HTMLElement =>
    screen.getByRole('textbox', { name: 'Message' })
  const pasteText = (target: HTMLElement, text: string): void => {
    fireEvent.paste(target, {
      clipboardData: { getData: () => text, files: [] }
    })
  }
  const undo = (target: HTMLElement, mod: 'metaKey' | 'ctrlKey'): void => {
    fireEvent.keyDown(target, { key: 'z', [mod]: true })
  }
  const redo = (target: HTMLElement, mod: 'metaKey' | 'ctrlKey'): void => {
    fireEvent.keyDown(target, { key: 'z', [mod]: true, shiftKey: true })
  }

  it.each([['metaKey'], ['ctrlKey']] as const)(
    'gives back the text from before a pasted link on %s+Z, and puts the link back on Shift+Z',
    mod => {
      renderComposer()
      const input = field()
      typeInto(input, 'bonjour ')
      pasteText(input, 'https://example.com')
      expect(input.textContent).toBe('bonjour https://example.com')

      undo(input, mod)
      expect(input.textContent).toBe('bonjour ')

      redo(input, mod)
      expect(input.textContent).toBe('bonjour https://example.com')
    }
  )

  it('gives back the selected text after a link was pasted over it', () => {
    renderComposer()
    const input = field()
    typeInto(input, 'see docs')
    selectIn(input, 4, 8)
    pasteText(input, 'https://example.com/docs')
    expect(input.textContent).toBe('see [docs](https://example.com/docs)')

    undo(input, 'metaKey')
    expect(input.textContent).toBe('see docs')
    expect(document.getSelection()?.toString()).toBe('docs')
  })

  it('takes the typing back with a second undo, then does nothing on an empty field', () => {
    renderComposer()
    const input = field()
    typeInto(input, 'bonjour ')
    pasteText(input, 'https://example.com')

    undo(input, 'metaKey')
    undo(input, 'metaKey')
    expect(input.textContent).toBe('')

    expect(() => {
      undo(input, 'metaKey')
      redo(input, 'metaKey')
      redo(input, 'metaKey')
    }).not.toThrow()
  })

  it('does nothing on ⌘Z in a field never typed in', () => {
    renderComposer()
    const input = field()
    expect(() => {
      undo(input, 'metaKey')
    }).not.toThrow()
    expect(input.textContent).toBe('')
  })

  it('does not bring a sent message back on ⌘Z: the field stays empty', () => {
    const onSend = jest.fn()
    renderComposer({ onSend })
    const input = field()
    typeInto(input, 'bonjour')
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSend).toHaveBeenCalledWith('bonjour', [])
    expect(input.textContent).toBe('')

    undo(input, 'metaKey')
    expect(input.textContent).toBe('')
  })

  it('forgets the redo once something else is typed after an undo', () => {
    renderComposer()
    const input = field()
    typeInto(input, 'bonjour ')
    pasteText(input, 'https://example.com')
    undo(input, 'metaKey')
    expect(input.textContent).toBe('bonjour ')

    typeInto(input, 'bonjour salut')
    redo(input, 'metaKey')
    expect(input.textContent).toBe('bonjour salut')
  })

  describe('typing steps', () => {
    beforeEach(() => {
      jest.useFakeTimers()
    })
    afterEach(() => {
      jest.useRealTimers()
    })

    it('takes two keystrokes 200 ms apart back in one ⌘Z', () => {
      renderComposer()
      const input = field()
      typeInto(input, 'a')
      jest.advanceTimersByTime(1500)
      typeInto(input, 'ab')
      jest.advanceTimersByTime(200)
      typeInto(input, 'abc')

      undo(input, 'metaKey')
      expect(input.textContent).toBe('a')
    })

    it('takes two keystrokes 1500 ms apart back in two ⌘Z', () => {
      renderComposer()
      const input = field()
      typeInto(input, 'a')
      jest.advanceTimersByTime(1500)
      typeInto(input, 'ab')
      jest.advanceTimersByTime(1500)
      typeInto(input, 'abc')

      undo(input, 'metaKey')
      expect(input.textContent).toBe('ab')
      undo(input, 'metaKey')
      expect(input.textContent).toBe('a')
    })
  })

  it('puts the link back on Ctrl+Y after Ctrl+Z', () => {
    renderComposer()
    const input = field()
    typeInto(input, 'bonjour ')
    pasteText(input, 'https://example.com')
    undo(input, 'ctrlKey')
    expect(input.textContent).toBe('bonjour ')

    fireEvent.keyDown(input, { key: 'y', ctrlKey: true })
    expect(input.textContent).toBe('bonjour https://example.com')
  })

  it('follows the Undo and Redo of the browser menu', () => {
    renderComposer()
    const input = field()
    typeInto(input, 'bonjour ')
    pasteText(input, 'https://example.com')
    const menu = (inputType: string): void => {
      input.dispatchEvent(
        new InputEvent('beforeinput', {
          inputType,
          bubbles: true,
          cancelable: true
        })
      )
    }

    menu('historyUndo')
    expect(input.textContent).toBe('bonjour ')
    menu('historyRedo')
    expect(input.textContent).toBe('bonjour https://example.com')
  })

  it('leaves the text alone on ⌘Z during an IME composition', () => {
    renderComposer()
    const input = field()
    typeInto(input, 'bonjour ')
    pasteText(input, 'https://example.com')
    fireEvent.compositionStart(input)

    undo(input, 'metaKey')
    expect(input.textContent).toBe('bonjour https://example.com')
  })
})

describe('Composer undo around a code card', () => {
  const matchMedia = window.matchMedia
  beforeEach(() => {
    window.matchMedia = jest.fn().mockReturnValue(everyMedia)
  })
  afterEach(() => {
    window.matchMedia = matchMedia
  })
  const formatting = {
    label: 'Formatting',
    labelFor: (f: string) => f,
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
  const codeCards = (): HTMLElement[] =>
    screen.queryAllByRole('textbox', { name: 'Code' })
  const textFields = (): HTMLElement[] =>
    screen.getAllByRole('textbox', { name: 'Message' })
  const typeKeys = (field: HTMLElement, keys: string): void => {
    let caret = field.textContent.length
    for (const key of keys) {
      const now = field.textContent
      typeInto(field, now.slice(0, caret) + key + now.slice(caret), caret + 1)
      caret += 1
    }
  }
  const frame = (): Promise<void> =>
    act(
      () =>
        new Promise<void>(resolve => {
          requestAnimationFrame(() => {
            resolve()
          })
        })
    )
  const undo = (): void => {
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: 'z',
      metaKey: true
    })
  }
  const redo = (): void => {
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: 'z',
      metaKey: true,
      shiftKey: true
    })
  }
  const screenText = (): string[] => [
    ...textFields().map(f => `text:${f.textContent}`),
    ...codeCards().map(c => `code:${(c as HTMLTextAreaElement).value}`)
  ]
  const countOf = (needle: string): number =>
    textFields().filter(f => f.textContent.includes(needle)).length
  const withCard = async (): Promise<void> => {
    renderComposer({ formatting })
    const [first] = textFields()
    if (!first) throw new Error('no field')
    typeInto(first, 'avant')
    // One line: a closing fence is only looked for on the line of its opening
    typeKeys(first, ' ```x = 1```')
    await frame()
  }

  it('makes the card first (setup sanity)', async () => {
    await withCard()
    expect(codeCards()).toHaveLength(1)
    expect((codeCards()[0] as HTMLTextAreaElement).value).toBe('x = 1')
    expect(textFields()[0]?.textContent.trim()).toBe('avant')
  })

  it('keeps one card, « avant » once and no backtick after ⌘Z in the focused field', async () => {
    await withCard()
    undo()
    await frame()
    expect(codeCards().length).toBeLessThanOrEqual(1)
    expect(countOf('avant')).toBe(1)
    expect(textFields().some(f => f.textContent.includes('```'))).toBe(false)
  })

  it('never makes more than one card nor loses « avant » over ⌘Z then ⇧⌘Z', async () => {
    await withCard()
    undo()
    await frame()
    redo()
    await frame()
    expect(codeCards().length).toBeLessThanOrEqual(1)
    expect(countOf('avant')).toBe(1)
    undo()
    redo()
    undo()
    await frame()
    expect(codeCards().length).toBeLessThanOrEqual(1)
    expect(countOf('avant')).toBe(1)
  })

  it('keeps one card and « avant » once over ⌘Z and ⇧⌘Z in the text before the card', async () => {
    await withCard()
    const [first] = textFields()
    if (!first) throw new Error('no field')
    act(() => {
      first.focus()
    })
    const seen: string[][] = []
    for (const step of [undo, undo, redo, redo, undo, redo]) {
      step()
      await frame()
      seen.push(screenText())
    }
    for (const state of seen) {
      expect(
        state.filter(l => l.startsWith('code:')).length
      ).toBeLessThanOrEqual(1)
      expect(state.filter(l => l.includes('avant')).length).toBe(1)
      expect(state.some(l => l.includes('```'))).toBe(false)
    }
  })

  it('takes a link pasted after a card back on ⌘Z and keeps the card', async () => {
    await withCard()
    const after = textFields()[1]
    if (!after) throw new Error('no text after the card')
    typeInto(after, 'voir ')
    fireEvent.paste(after, {
      clipboardData: { getData: () => 'https://example.com', files: [] }
    })
    expect(after.textContent).toBe('voir https://example.com')

    undo()
    await frame()
    expect(codeCards()).toHaveLength(1)
    expect((codeCards()[0] as HTMLTextAreaElement).value).toBe('x = 1')
    expect(textFields().some(f => f.textContent.includes('https://'))).toBe(
      false
    )
  })
})
