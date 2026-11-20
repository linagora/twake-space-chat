/** @jest-environment jsdom */
import { fireEvent, render, screen } from '@testing-library/react'

import { createTheme, ThemeProvider } from '@linagora/twake-mui'

import { Composer } from './Composer'

const theme = createTheme({ cssVariables: true })
const SILENT = 'Send without sound'
const ENTRY = 'Schedule message'
const REASON = 'Not available in an encrypted room'
const SCHEDULED = 'Scheduled messages'

const typeInto = (field: HTMLElement, value: string): void => {
  field.focus()
  field.textContent = value
  const node = field.firstChild ?? field
  document
    .getSelection()
    ?.setBaseAndExtent(node, value.length, node, value.length)
  fireEvent.input(field)
}

type Props = Parameters<typeof Composer>[0]

const renderComposer = (props: Partial<Props> = {}): void => {
  render(
    <ThemeProvider theme={theme}>
      <Composer
        placeholder="Message"
        attachLabel="Attach"
        sendLabel="Send"
        sendSilentLabel={SILENT}
        schedule={{ label: ENTRY, onSelect: () => undefined }}
        onSend={() => undefined}
        {...props}
      />
    </ThemeProvider>
  )
}

const field = (): HTMLElement =>
  screen.getByRole('textbox', { name: 'Message' })
// By test id: while the menu is open the page behind it is hidden from roles
const sendButton = (): HTMLElement => screen.getByTestId('composer-send')
const openMenu = (): void => {
  typeInto(field(), 'see you at nine')
  fireEvent.contextMenu(sendButton())
}

// Issue #1185, « Schedule message »: the second entry of the menu of Send
// (D714). `schedule = { label, disabledReason?, onSelect(text, picked) }`:
// choosing it sends nothing and leaves the draft, the screen asks for the
// moment. `scheduled = { label, onClick }`: the button that opens the
// scheduled messages of the room.
describe.each(['new', 'classic'] as const)(
  'Composer, schedule message (%s layout)',
  layout => {
    it('offers « Schedule message » under « Send without sound »', () => {
      renderComposer({ layout })
      openMenu()

      const entries = screen
        .getAllByRole('menuitem')
        .map(entry => entry.textContent)
      expect(entries).toEqual([SILENT, ENTRY])
      expect(screen.getByTestId('composer-schedule').textContent).toBe(ENTRY)
    })

    it('hands the draft over without sending it, and leaves it in the field', () => {
      const onSend = jest.fn()
      const onSelect = jest.fn()
      renderComposer({ layout, onSend, schedule: { label: ENTRY, onSelect } })
      openMenu()

      fireEvent.click(screen.getByRole('menuitem', { name: ENTRY }))

      expect(onSelect).toHaveBeenCalledTimes(1)
      expect(onSelect).toHaveBeenCalledWith('see you at nine', [])
      expect(onSend).not.toHaveBeenCalled()
      expect(field().textContent).toBe('see you at nine')
      expect(screen.queryByRole('menu')).toBeNull()
    })

    it('keeps the draft and schedules nothing when the menu is dismissed', () => {
      const onSelect = jest.fn()
      renderComposer({ layout, schedule: { label: ENTRY, onSelect } })
      openMenu()

      fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })

      expect(onSelect).not.toHaveBeenCalled()
      expect(field().textContent).toBe('see you at nine')
    })

    it('is not in the menu where the screen does not offer it', () => {
      renderComposer({ layout, schedule: undefined })
      openMenu()

      expect(
        screen.getAllByRole('menuitem').map(entry => entry.textContent)
      ).toEqual([SILENT])
    })

    it('opens the menu for it alone, where sending without sound is not offered', () => {
      renderComposer({ layout, sendSilentLabel: undefined })
      openMenu()

      expect(
        screen.getAllByRole('menuitem').map(entry => entry.textContent)
      ).toEqual([ENTRY])
    })

    it('shows it disabled with its reason, and hands nothing over, where it cannot be used', () => {
      const onSelect = jest.fn()
      const onSend = jest.fn()
      renderComposer({
        layout,
        onSend,
        schedule: { label: ENTRY, disabledReason: REASON, onSelect }
      })
      openMenu()

      const entry = screen.getByTestId('composer-schedule')
      expect(entry.getAttribute('aria-disabled')).toBe('true')
      expect(entry.textContent).toContain(ENTRY)
      expect(screen.getByText(REASON)).toBeTruthy()
      // « Send without sound » stays usable beside it
      expect(
        screen
          .getByRole('menuitem', { name: SILENT })
          .getAttribute('aria-disabled')
      ).not.toBe('true')
      // A press only closes the menu: the field is read once it is closed
      fireEvent.click(entry)

      expect(onSelect).not.toHaveBeenCalled()
      expect(onSend).not.toHaveBeenCalled()
      expect(screen.queryByRole('menu')).toBeNull()
      expect(field().textContent).toBe('see you at nine')
    })

    it('has no menu to open while there is nothing to send', () => {
      renderComposer({
        layout,
        voice: { label: 'Record', onClick: () => undefined }
      })

      fireEvent.contextMenu(screen.getByRole('button', { name: 'Record' }))

      expect(screen.queryByRole('menuitem', { name: ENTRY })).toBeNull()
    })

    it('shows the « Scheduled messages » button only when the screen gives it', () => {
      const onClick = jest.fn()
      renderComposer({ layout })
      expect(screen.queryByRole('button', { name: SCHEDULED })).toBeNull()

      renderComposer({ layout, scheduled: { label: SCHEDULED, onClick } })
      const button = screen.getByRole('button', { name: SCHEDULED })
      expect(button.getAttribute('data-testid')).toBe('composer-scheduled')
      fireEvent.click(button)

      expect(onClick).toHaveBeenCalledTimes(1)
    })
  }
)
