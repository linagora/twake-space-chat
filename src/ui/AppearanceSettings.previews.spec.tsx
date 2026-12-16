/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { AppearanceSettings } from './AppearanceSettings'
import { ChatAppProvider } from './chatAppContext'
import {
  readDisplayPreferences,
  saveDisplayPreferences
} from './displayPreferences'

/*
 * Settings › Personalization (need of Clément, 2026-11-14): « Read receipts
 * under messages », « Message field » and « Messages » are cards with a live
 * preview, as « Layout » and « Room list » already are: real pieces of the
 * app on made-up data, inert, one card per choice, the preview of a card
 * showing that choice whatever is saved. A click on a card chooses it and
 * saves through the same savers as before.
 */

jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useLocation: () => ({ pathname: '/settings/appearance', search: '' })
}))
jest.mock('@/app/embedSignIn', () => ({ isEmbedded: () => false }))

const ACCOUNT = '@me:twake.app'

beforeAll(() => {
  Object.assign(window, {
    matchMedia: (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined
    })
  })
})

beforeEach(() => {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    value: 1300
  })
  Object.defineProperty(window.screen, 'width', {
    configurable: true,
    value: 1920
  })
  localStorage.clear()
  saveDisplayPreferences({ seenStyle: 'ticks', bubbleAlign: 'own-right' })
})

afterEach(() => {
  localStorage.clear()
})

const renderSettings = (
  saved: 'new' | 'compact' = 'new'
): { repository: InMemoryChatRepository; analytics: InMemoryAnalytics } => {
  const repository = new InMemoryChatRepository({})
  repository.composerStyle = saved
  const analytics = new InMemoryAnalytics()
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics
  })
  renderWithTheme(
    <I18nProvider lang="en">
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ChatAppProvider value={{ app, accountKey: ACCOUNT, userId: ACCOUNT }}>
          {withToasts(<AppearanceSettings />)}
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
  return { repository, analytics }
}

/** The card of a choice: its radio's label, which holds the preview. */
const card = (radioTestId: string): HTMLElement => {
  const label = screen.getByTestId(radioTestId).closest('label')
  if (!label) throw new Error(`${radioTestId} is not in a card`)
  return label
}
const previewOf = (radioTestId: string, previewTestId: string): HTMLElement =>
  within(card(radioTestId)).getByTestId(previewTestId)

/** Inert as the others: no control for the keyboard or a screen reader. */
const expectInert = (preview: HTMLElement): void => {
  expect(preview.closest('[inert]')).not.toBeNull()
  expect(preview.closest('[aria-hidden="true"]')).not.toBeNull()
}

describe('« Read receipts under messages »', () => {
  const CHOICES = ['ticks', 'avatars', 'names'] as const

  it('is one card per choice, each with the preview of that choice, inert', async () => {
    renderSettings()
    await screen.findByTestId('composer-style-new')

    for (const choice of CHOICES) {
      const preview = previewOf(`seen-style-${choice}`, 'seen-style-preview')
      expect(preview.getAttribute('data-seen-style')).toBe(choice)
      expectInert(preview)
      // A message bubble, the read receipts under it
      expect(
        within(preview).getAllByTestId('preview-message')
      ).not.toHaveLength(0)
    }
  })

  it('shows ticks, avatars or names under the message, as the card says', async () => {
    renderSettings()
    await screen.findByTestId('composer-style-new')

    const ticks = previewOf('seen-style-ticks', 'seen-style-preview')
    const avatars = previewOf('seen-style-avatars', 'seen-style-preview')
    const names = previewOf('seen-style-names', 'seen-style-preview')
    expect(within(ticks).queryByTestId('preview-ticks')).not.toBeNull()
    expect(within(avatars).queryByTestId('preview-seen-avatars')).not.toBeNull()
    expect(within(names).queryByTestId('preview-seen-names')).not.toBeNull()
    // And not the one of another card
    expect(within(ticks).queryByTestId('preview-seen-avatars')).toBeNull()
    expect(within(ticks).queryByTestId('preview-seen-names')).toBeNull()
    expect(within(avatars).queryByTestId('preview-seen-names')).toBeNull()
    expect(within(names).queryByTestId('preview-seen-avatars')).toBeNull()
    // The names are written out
    expect(
      within(names).getByTestId('preview-seen-names').textContent.trim()
    ).not.toBe('')
  })

  it('draws every card as its choice, whichever choice is saved', async () => {
    saveDisplayPreferences({ seenStyle: 'names' })
    renderSettings()
    await screen.findByTestId('composer-style-new')

    const ticks = previewOf('seen-style-ticks', 'seen-style-preview')
    expect(within(ticks).queryByTestId('preview-seen-names')).toBeNull()
    expect(within(ticks).queryByTestId('preview-ticks')).not.toBeNull()
  })

  it('chooses and saves the card on a click on its preview, and counts it', async () => {
    const { analytics } = renderSettings()
    await screen.findByTestId('composer-style-new')

    fireEvent.click(previewOf('seen-style-avatars', 'seen-style-preview'))

    await waitFor(() => {
      expect(
        screen.getByTestId<HTMLInputElement>('seen-style-avatars').checked
      ).toBe(true)
    })
    expect(readDisplayPreferences().seenStyle).toBe('avatars')
    expect(analytics.events).toContainEqual({
      name: 'display_setting_changed',
      setting: 'seen_style',
      value: 'avatars',
      input: 'pointer'
    })
  })

  it('keeps the group named for a screen reader, the choice checked', async () => {
    saveDisplayPreferences({ seenStyle: 'names' })
    renderSettings()
    await screen.findByTestId('composer-style-new')

    const group = screen.getByRole('radiogroup', {
      name: 'Read receipts under messages'
    })
    expect(within(group).getByRole('radio', { name: 'Names' })).toBe(
      screen.getByTestId('seen-style-names')
    )
    expect(
      screen.getByTestId<HTMLInputElement>('seen-style-names').checked
    ).toBe(true)
  })
})

describe('« Message field »', () => {
  it('is one card per choice, each with the preview of that field, inert', async () => {
    renderSettings()
    await screen.findByTestId('composer-style-new')

    for (const choice of ['new', 'compact'] as const) {
      const preview = previewOf(
        `composer-style-${choice}`,
        'composer-style-preview'
      )
      expect(preview.getAttribute('data-composer-style')).toBe(choice)
      expectInert(preview)
    }
  })

  it('draws the new field with its row of tools, « + » inside the field, no bar of formats', async () => {
    renderSettings('compact')
    await screen.findByTestId('composer-style-new')

    const preview = previewOf('composer-style-new', 'composer-style-preview')

    expect(
      within(preview).queryByTestId('composer-formatting-toggle')
    ).not.toBeNull()
    expect(within(preview).queryByTestId('format-bullet_list')).toBeNull()
    expect(
      within(preview)
        .getByTestId('composer-attach')
        .closest('[data-testid="composer-field"]')
    ).not.toBeNull()
  })

  it('draws the compact field in one row, « + » outside the pill that holds the tools', async () => {
    renderSettings('new')
    await screen.findByTestId('composer-style-new')

    const preview = previewOf(
      'composer-style-compact',
      'composer-style-preview'
    )

    expect(
      within(preview).queryByTestId('composer-formatting-toggle')
    ).not.toBeNull()
    expect(within(preview).queryByTestId('format-bullet_list')).toBeNull()
    expect(
      within(preview)
        .getByTestId('composer-attach')
        .closest('[data-testid="composer-field"]')
    ).toBeNull()
  })

  it('offers no card for the removed classic composer', async () => {
    renderSettings()
    await screen.findByTestId('composer-style-new')

    expect(screen.queryByTestId('composer-style-classic')).toBeNull()
    expect(screen.getByTestId('composer-style-compact')).toBeTruthy()
  })

  it('takes no focus: nothing of the drawn field is a control to tab to', async () => {
    renderSettings()
    await screen.findByTestId('composer-style-new')

    for (const choice of ['new', 'compact'] as const) {
      const preview = previewOf(
        `composer-style-${choice}`,
        'composer-style-preview'
      )
      // The only focusable thing of a card is its radio
      expect(
        within(card(`composer-style-${choice}`)).getAllByRole('radio')
      ).toHaveLength(1)
      expect(
        within(preview)
          .queryAllByRole('button', { hidden: true })
          .every(button => button.closest('[inert]') !== null)
      ).toBe(true)
    }
  })

  it('chooses and saves the card in the account on a click on its preview', async () => {
    const { repository, analytics } = renderSettings()
    await screen.findByTestId('composer-style-new')

    fireEvent.click(
      previewOf('composer-style-compact', 'composer-style-preview')
    )

    await waitFor(() => {
      expect(repository.composerStyle).toBe('compact')
    })
    expect(analytics.events).toContainEqual({
      name: 'composer_style_changed',
      style: 'compact',
      input: 'pointer',
      source: 'settings',
      viewport: '1280-1679',
      screen: '1680-up'
    })
  })
})

describe('« Messages »', () => {
  const ownOf = (preview: HTMLElement, own: boolean): HTMLElement => {
    const found = within(preview)
      .getAllByTestId('preview-message')
      .find(message => message.getAttribute('data-own') === String(own))
    if (!found) throw new Error(`no ${own ? 'own' : 'other'} message`)
    return found
  }

  it('is one card per choice, each with the preview of that alignment, inert', async () => {
    renderSettings()
    await screen.findByTestId('composer-style-new')

    for (const choice of ['own-right', 'left']) {
      const preview = previewOf(`align-${choice}`, 'align-preview')
      expect(preview.getAttribute('data-bubble-align')).toBe(choice)
      expectInert(preview)
      // One message of the user, one of someone else
      expect(ownOf(preview, true).textContent.trim()).not.toBe('')
      expect(ownOf(preview, false).textContent.trim()).not.toBe('')
    }
  })

  it('puts the own message on the right and the other on the left for « Mine on the right »', async () => {
    renderSettings()
    await screen.findByTestId('composer-style-new')

    const preview = previewOf('align-own-right', 'align-preview')

    expect(ownOf(preview, true).getAttribute('data-align')).toBe('end')
    expect(ownOf(preview, false).getAttribute('data-align')).toBe('start')
  })

  it('puts both on the left for « All on the left »', async () => {
    renderSettings()
    await screen.findByTestId('composer-style-new')

    const preview = previewOf('align-left', 'align-preview')

    expect(ownOf(preview, true).getAttribute('data-align')).toBe('start')
    expect(ownOf(preview, false).getAttribute('data-align')).toBe('start')
  })

  it('draws both messages of « All on the left » as flat rows, none with a bubble or a tail', async () => {
    renderSettings()
    await screen.findByTestId('composer-style-new')

    const preview = previewOf('align-left', 'align-preview')

    for (const own of [true, false]) {
      const message = ownOf(preview, own)
      expect(
        message.querySelector('[data-message]')?.getAttribute('data-flat')
      ).toBe('true')
      expect(within(message).queryByTestId('message-bubble')).toBeNull()
      expect(within(message).queryByTestId('bubble-tail')).toBeNull()
    }
  })

  it('draws both messages of « Mine on the right » as bubbles', async () => {
    renderSettings()
    await screen.findByTestId('composer-style-new')

    const preview = previewOf('align-own-right', 'align-preview')

    for (const own of [true, false]) {
      const message = ownOf(preview, own)
      expect(
        message.querySelector('[data-message]')?.getAttribute('data-flat')
      ).toBeNull()
      expect(within(message).getByTestId('message-bubble')).toBeTruthy()
    }
  })

  it('chooses and saves the card on a click on its preview, and counts it', async () => {
    const { analytics } = renderSettings()
    await screen.findByTestId('composer-style-new')

    fireEvent.click(previewOf('align-left', 'align-preview'))

    await waitFor(() => {
      expect(screen.getByTestId<HTMLInputElement>('align-left').checked).toBe(
        true
      )
    })
    expect(readDisplayPreferences().bubbleAlign).toBe('left')
    expect(analytics.events).toContainEqual({
      name: 'display_setting_changed',
      setting: 'bubble_align',
      value: 'left',
      input: 'pointer'
    })
  })
})
