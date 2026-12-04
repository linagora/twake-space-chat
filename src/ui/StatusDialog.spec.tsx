/** @jest-environment jsdom */
// Bob, 2026-11-09: a status of 100 characters, cut in silence, overflowed
// « Contact info ». Decision: 60 characters at most, the field says so as
// the fields of a poll do (a counter close to the cap, D344).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { type ReactElement } from 'react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryPresence } from '@/test/fakes/InMemoryPresence'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { StatusDialog } from './StatusDialog'
import { ChatAppProvider, useChatApp } from './chatAppContext'
import { saveDisplayPreferences } from './displayPreferences'
import { ToastHost } from './toasts'
import { useStatus } from './useStatus'

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

/** What the rest of the app shows of the status of the user. */
function StatusProbe(): ReactElement {
  const { userId } = useChatApp()
  return <output aria-label="shown status">{useStatus(userId) ?? ''}</output>
}

function renderDialog(
  rules = new InMemoryChatRepository({}),
  presence = new InMemoryPresence(),
  onClose: () => void = () => undefined
): InMemoryPresence {
  const app = createChatApp({
    ...chatPorts(rules),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    presence
  })
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <ChatAppProvider
        value={{ app, accountKey: '@a:localhost', userId: '@a:localhost' }}
      >
        <StatusDialog onClose={onClose} />
        <StatusProbe />
        <ToastHost />
      </ChatAppProvider>
    </QueryClientProvider>
  )
  return presence
}

const field = (): HTMLElement =>
  screen.getByRole('textbox', { name: 'status.field' })

describe('StatusDialog, a status of 60 characters at most', () => {
  it('the status field takes 60 characters, no more', () => {
    renderDialog()

    expect(field().getAttribute('maxlength')).toBe('60')
  })

  it('close to the cap, the field counts the characters out of 60', () => {
    renderDialog()

    fireEvent.change(field(), { target: { value: 'x'.repeat(45) } })

    expect(screen.getByText('45/60')).not.toBeNull()
  })

  it('a longer status pasted in is saved cut to 60 characters', async () => {
    const presence = renderDialog()

    fireEvent.change(field(), { target: { value: 'M'.repeat(70) } })
    fireEvent.click(screen.getByRole('button', { name: 'status.save' }))

    await waitFor(() => {
      expect(presence.saved).toEqual(['M'.repeat(60)])
    })
  })
})

/*
 * « Do not disturb » is the master push rule of the account (Clément,
 * 2026-11-10): the preset of the same name shows it and writes it (D439:
 * choosing it turns Do not disturb on, choosing another preset turns it
 * off). After a reload with the rule on, the preset is « Do not disturb ».
 */
describe('StatusDialog, the preset « Do not disturb » is the master rule', () => {
  const preset = (name: string): HTMLInputElement =>
    screen.getByRole('radio', { name }) as HTMLInputElement

  beforeEach(() => {
    localStorage.clear()
    saveDisplayPreferences({
      statusPreset: 'available',
      ...({ doNotDisturb: false } as object)
    })
  })

  // Clément, 2026-12-04: the moon is what the others see of Do not disturb
  it('draws the moon, not the red dot, beside « Do not disturb »', () => {
    renderDialog()

    const label = preset('status.dnd').closest('label') as HTMLElement
    expect(within(label).queryByTestId('choice-dot-error')).toBeNull()
    expect(within(label).getByTestId('choice-dot-dnd')).toBeTruthy()
    // The other presets keep their coloured dot
    const away = preset('status.away').closest('label') as HTMLElement
    expect(within(away).getByTestId('choice-dot-warning')).toBeTruthy()
  })

  it('shows « Do not disturb » when the master rule is on, whatever the device kept', async () => {
    const rules = new InMemoryChatRepository({})
    rules.changeDoNotDisturbElsewhere(true)

    renderDialog(rules)

    await waitFor(() => {
      expect(preset('status.dnd').checked).toBe(true)
    })
    expect(preset('status.available').checked).toBe(false)
  })

  it('does not show « Do not disturb » the device kept while the master rule is off', async () => {
    // Kept by the version of D650
    saveDisplayPreferences({
      statusPreset: 'dnd',
      ...({ doNotDisturb: true } as object)
    })

    renderDialog()
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0))
    })

    expect(preset('status.dnd').checked).toBe(false)
  })

  it('saved with « Do not disturb », turns the master rule on', async () => {
    const rules = new InMemoryChatRepository({})
    const presence = renderDialog(rules)

    fireEvent.click(preset('status.dnd'))
    fireEvent.click(screen.getByRole('button', { name: 'status.save' }))

    await waitFor(async () => {
      expect(await rules.fetchDoNotDisturb()).toBe(true)
    })
    expect(presence.preset).toBe('dnd')
  })

  it('saved with another preset, turns the master rule off', async () => {
    const rules = new InMemoryChatRepository({})
    rules.changeDoNotDisturbElsewhere(true)
    renderDialog(rules)
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0))
    })

    fireEvent.click(preset('status.away'))
    fireEvent.click(screen.getByRole('button', { name: 'status.save' }))

    await waitFor(async () => {
      expect(await rules.fetchDoNotDisturb()).toBe(false)
    })
  })

  it('a refused rule saves nothing, says so, and shows the preset as before', async () => {
    saveDisplayPreferences({ statusPreset: 'away' })
    const rules = new InMemoryChatRepository({})
    rules.failsDoNotDisturb = true
    const presence = renderDialog(rules)

    fireEvent.click(preset('status.dnd'))
    fireEvent.click(screen.getByRole('button', { name: 'status.save' }))

    // The toast of a failed action (the dialog hides it from the roles)
    expect(await screen.findByText('chat.actionFailed')).not.toBeNull()
    await waitFor(() => {
      expect(preset('status.away').checked).toBe(true)
    })
    expect(preset('status.dnd').checked).toBe(false)
    expect(
      (
        JSON.parse(localStorage.getItem('twake-chat.display') ?? '{}') as {
          statusPreset?: string
        }
      ).statusPreset
    ).toBe('away')
    expect(presence.saved).toEqual([])
    expect(presence.preset).toBeNull()
    expect(await rules.fetchDoNotDisturb()).toBe(false)
  })
})

describe('StatusDialog, Enter and the IME', () => {
  const type = (): void => {
    fireEvent.change(field(), { target: { value: 'In a meeting' } })
  }

  it('Enter saves the status', async () => {
    const presence = renderDialog()
    type()

    fireEvent.keyDown(field(), { key: 'Enter', code: 'Enter', keyCode: 13 })

    await waitFor(() => {
      expect(presence.saved).toEqual(['In a meeting'])
    })
  })

  it('Enter that confirms an IME candidate does not save', async () => {
    const presence = renderDialog()
    type()

    fireEvent.keyDown(field(), {
      key: 'Enter',
      code: 'Enter',
      keyCode: 229,
      isComposing: true
    })

    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 20))
    })
    expect(presence.saved).toEqual([])
  })

  it('Chrome/Firefox: Enter with isComposing true and no keyCode 229 does not save', async () => {
    const presence = renderDialog()
    type()

    fireEvent.keyDown(field(), {
      key: 'Enter',
      code: 'Enter',
      isComposing: true
    })

    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 20))
    })
    expect(presence.saved).toEqual([])
  })

  it('Safari: Enter that confirms an IME candidate (keyCode 229, isComposing false) does not save', async () => {
    const presence = renderDialog()
    type()

    fireEvent.keyDown(field(), {
      key: 'Enter',
      code: 'Enter',
      keyCode: 229,
      isComposing: false
    })

    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 20))
    })
    expect(presence.saved).toEqual([])
  })
})

// #1255: the second change in a row hung for several seconds. The dialog
// must not wait for the save (nor for the status read again) to close.
describe('StatusDialog, a save is not waited for (#1255)', () => {
  it('closes at once while the status is still being sent', async () => {
    let release: () => void = () => undefined
    const slow = new InMemoryPresence()
    slow.saveStatus = async text => {
      slow.saved.push(text)
      await new Promise<void>(resolve => {
        release = resolve
      })
      return { ok: true }
    }
    const onClose = jest.fn()
    renderDialog(new InMemoryChatRepository({}), slow, onClose)

    fireEvent.change(field(), { target: { value: 'Back at 3' } })
    fireEvent.click(screen.getByRole('button', { name: 'status.save' }))

    await waitFor(() => {
      expect(slow.saved).toEqual(['Back at 3'])
    })
    expect(onClose).toHaveBeenCalled()
    release()
  })
})

describe('StatusDialog, shown at once, put back when refused (#1255)', () => {
  const shown = (): string => screen.getByLabelText('shown status').textContent

  it('shows the status trimmed at once, before the server has answered', async () => {
    const slow = new InMemoryPresence()
    slow.saveStatus = () => new Promise(() => undefined)
    renderDialog(new InMemoryChatRepository({}), slow)
    // Let the first reading of the status end, as it would before a click
    await act(() => Promise.resolve())

    fireEvent.change(field(), { target: { value: '  Back at 3  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'status.save' }))

    await waitFor(() => {
      expect(shown()).toBe('Back at 3')
    })
  })

  it('puts the old status back and tells so when the server refuses', async () => {
    const presence = new InMemoryPresence()
    presence.statuses.set('@a:localhost', 'Old')
    presence.saveStatus = () =>
      Promise.resolve({ ok: false, error: 'request_failed' })
    renderDialog(new InMemoryChatRepository({}), presence)
    await waitFor(() => {
      expect(shown()).toBe('Old')
    })

    fireEvent.change(field(), { target: { value: 'New' } })
    fireEvent.click(screen.getByRole('button', { name: 'status.save' }))

    await waitFor(() => {
      expect(shown()).toBe('Old')
    })
    expect(await screen.findByText(/chat\.actionFailed/)).not.toBeNull()
  })
})
