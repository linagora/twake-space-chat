/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { AttachmentDialog } from './AttachmentDialog'
import { type ComposerTrigger } from '../Composer/types'

const video = {
  src: 'blob:clip',
  kind: 'video' as const,
  name: 'Screen Recording.mov',
  sizeLabel: '1.8 KB'
}

function renderDialog(): void {
  renderWithTheme(
    <AttachmentDialog
      title="Send Screen Recording.mov"
      previews={[video]}
      placeholder="Add caption"
      attachLabel="Attach"
      sendLabel="Send"
      closeLabel="Close"
      onSend={jest.fn()}
      onAttach={jest.fn()}
      onCancel={jest.fn()}
    />
  )
}

describe('AttachmentDialog', () => {
  it('shows a frame of a video, never playing', () => {
    renderDialog()

    const frame = screen.getByTestId('attachment-video')
    expect(frame.getAttribute('src')).toBe('blob:clip#t=0.1')
    expect(frame.hasAttribute('controls')).toBe(false)
    expect(frame.hasAttribute('autoplay')).toBe(false)
  })

  it('shows the name and size of a video the browser cannot read', () => {
    renderDialog()

    fireEvent.error(screen.getByTestId('attachment-video'))

    expect(screen.queryByTestId('attachment-video')).toBeNull()
    expect(screen.getByTestId('attachment-file').textContent).toBe(
      'Screen Recording.mov1.8 KB'
    )
  })

  // Report of 2026-11-09 (Bob): in the dialog of a photo, the people after
  // « @ » were cut by the dialog and could not be scrolled. Rule of the
  // product owner: no menu or popup is cut by the layout that shows it
  describe('the people after « @ » in the caption', () => {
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
      suggest: query =>
        people
          .filter(name => name.toLowerCase().startsWith(query.toLowerCase()))
          .map(name => ({ id: `@${name.toLowerCase()}:x`, label: name }))
    }
    const photo = {
      src: 'blob:photo',
      kind: 'image' as const,
      name: 'photo.png',
      sizeLabel: '2.4 MB'
    }

    // The caption is a contenteditable: the browser writes the page, then
    // says so with an input event
    const typeInCaption = (value: string): HTMLElement => {
      const field = screen.getByRole('textbox', { name: 'Add caption' })
      field.focus()
      field.textContent = value
      const node = field.firstChild ?? field
      document
        .getSelection()
        ?.setBaseAndExtent(node, value.length, node, value.length)
      fireEvent.input(field)
      return field
    }

    const openCaption = (): {
      onSend: jest.Mock
      onCancel: jest.Mock
    } => {
      const onSend = jest.fn()
      const onCancel = jest.fn()
      renderWithTheme(
        <AttachmentDialog
          title="Send photo.png"
          previews={[photo]}
          placeholder="Add caption"
          attachLabel="Attach"
          sendLabel="Send"
          closeLabel="Close"
          triggers={[mentions]}
          onSend={onSend}
          onAttach={jest.fn()}
          onCancel={onCancel}
        />
      )
      return { onSend, onCancel }
    }

    // A z-index of the theme is a CSS variable, set on the root, maybe
    // raised: « calc(var(--twake-zIndex-modal) + 1) »
    const zIndexOf = (value: string): number => {
      const root = getComputedStyle(document.documentElement)
      const plain = value.replace(/var\((--[\w-]+)\)/g, (_, name: string) =>
        root.getPropertyValue(name).trim()
      )
      const sum = /^calc\((-?\d+) ([+-]) (\d+)\)$/.exec(plain)
      if (!sum) return Number.parseInt(plain, 10)
      const [, left, sign, right] = sum
      return Number(left) + (sign === '+' ? 1 : -1) * Number(right)
    }
    // The layer of an element among those of the page: the z-index of its
    // outermost positioned ancestor that sets one (a z-index on an element
    // that is not positioned stacks nothing)
    const layerOf = (element: HTMLElement): number => {
      const chain: HTMLElement[] = []
      for (
        let node: HTMLElement | null = element;
        node && node !== document.body;
        node = node.parentElement
      ) {
        chain.unshift(node)
      }
      for (const node of chain) {
        const style = getComputedStyle(node)
        const layer = zIndexOf(style.zIndex)
        const isPositioned = !['', 'static'].includes(style.position)
        if (isPositioned && !Number.isNaN(layer)) return layer
      }
      return 0
    }

    it('shows outside the dialog, so that the dialog never cuts them, still linked to the caption', () => {
      openCaption()
      const field = typeInCaption('@a')

      const list = screen.getByRole('listbox', { name: 'People' })
      // The paper of the dialog is what clips its content
      expect(screen.getByRole('dialog').contains(list)).toBe(false)
      // The caption still names the list and its highlighted person
      expect(field.getAttribute('aria-controls')).toBe(list.id)
      const active = field.getAttribute('aria-activedescendant')
      expect(active).not.toBeNull()
      const highlighted = document.getElementById(active ?? '')
      expect(highlighted?.textContent).toBe('Ada')
      expect(list.contains(highlighted)).toBe(true)
    })

    it('stands above the dialog', () => {
      openCaption()
      typeInCaption('@')

      const list = screen.getByRole('listbox', { name: 'People' })
      expect(layerOf(list)).toBeGreaterThan(layerOf(screen.getByRole('dialog')))
    })

    it('scrolls inside its own box instead of growing past the screen', () => {
      openCaption()
      typeInCaption('@')

      const list = getComputedStyle(
        screen.getByRole('listbox', { name: 'People' })
      )
      expect(['auto', 'scroll']).toContain(list.overflowY)
      expect(['', 'none']).not.toContain(list.maxHeight)
    })

    it('writes the person clicked into the caption, the dialog stays open', () => {
      const { onSend, onCancel } = openCaption()
      typeInCaption('@a')

      // jsdom splits the name around the <mark> of the typed letters
      const ada = screen
        .getAllByRole('option')
        .find(each => each.textContent === 'Ada')
      if (!ada) throw new Error('no Ada option')
      // A whole click, as the mouse makes it
      fireEvent.mouseDown(ada)
      fireEvent.mouseUp(ada)
      fireEvent.click(ada)

      expect(screen.queryByRole('listbox')).toBeNull()
      expect(onCancel).not.toHaveBeenCalled()
      expect(screen.getByTestId('attachment-dialog')).toBeTruthy()
      fireEvent.click(screen.getByRole('button', { name: 'Send' }))
      expect(onSend).toHaveBeenCalledWith(expect.stringContaining('Ada'), [
        expect.objectContaining({ id: '@ada:x' })
      ])
    })

    it('writes the highlighted person on Enter, without sending', () => {
      const { onSend, onCancel } = openCaption()
      const field = typeInCaption('@a')

      fireEvent.keyDown(field, { key: 'Enter' })

      expect(onSend).not.toHaveBeenCalled()
      expect(screen.queryByRole('listbox')).toBeNull()
      expect(field.textContent).toContain('Ada')
      expect(onCancel).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button', { name: 'Send' }))
      expect(onSend).toHaveBeenCalledWith(expect.stringContaining('Ada'), [
        expect.objectContaining({ id: '@ada:x' })
      ])
    })

    // Another bug, found while writing these (2026-11-09): Escape with the
    // list open cancels the whole dialog, photo and caption with it. The
    // keydown starts in the caption, inside the dialog: wherever the list
    // is drawn, the dialog closes on it unless the composer keeps it
    it('closes on Escape, the dialog and its caption stay (a bug of its own: drawing the list elsewhere does not fix it)', () => {
      const { onCancel } = openCaption()
      const field = typeInCaption('@a')

      fireEvent.keyDown(field, { key: 'Escape' })

      expect(screen.queryByRole('listbox')).toBeNull()
      expect(onCancel).not.toHaveBeenCalled()
      expect(field.textContent).toBe('@a')
    })
  })

  it('shows a tile with the name and size of any other file', () => {
    renderWithTheme(
      <AttachmentDialog
        title="Send 2 files"
        previews={[
          video,
          {
            src: 'notes.txt',
            kind: 'file',
            name: 'notes.txt',
            sizeLabel: '22 B'
          }
        ]}
        placeholder="Add caption"
        attachLabel="Attach"
        sendLabel="Send"
        closeLabel="Close"
        onSend={jest.fn()}
        onAttach={jest.fn()}
        onCancel={jest.fn()}
      />
    )

    expect(screen.getByTestId('attachment-file').textContent).toBe(
      'notes.txt22 B'
    )
  })
})
