/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { type SupportedLanguage } from '@/app/languages'
import { type Scribe } from '@/application/ports/Scribe'
import { type ScribePrompt } from '@/domain/scribe'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { AppearanceSettings } from './AppearanceSettings'
import { ChatAppProvider } from './chatAppContext'

/*
 * Settings › Appearance, under Language (2026-11-09): the automatic
 * translation of received messages by the Scribe, off by default, one
 * language when on. Only where the workplace has a Scribe.
 */

jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useLocation: () => ({ pathname: '/settings/appearance', search: '' })
}))
jest.mock('@/app/embedSignIn', () => ({ isEmbedded: () => false }))

const ACCOUNT = '@me:twake.app'

/** The help under the language: where the text of the messages goes. */
const HELP =
  'The text of the messages you receive goes to the Scribe of your workplace, never in encrypted rooms. Your first “Translate with Scribe” on a message signs you in to the Scribe.'

beforeAll(() => {
  // jsdom has no media queries: none matches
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

const aScribe = (): Scribe => ({
  host: () => 'stack.example',
  isSignedIn: () => true,
  signIn: () => Promise.resolve(),
  rewrite: () => Promise.resolve('translated')
})

const renderSettings = (
  options: {
    lang?: SupportedLanguage
    scribe?: Scribe | null
    saved?: ScribePrompt | null
  } = {}
): { repository: InMemoryChatRepository; analytics: InMemoryAnalytics } => {
  const scribe = options.scribe === undefined ? aScribe() : options.scribe
  const repository = new InMemoryChatRepository({})
  repository.autoTranslate = options.saved ?? null
  const analytics = new InMemoryAnalytics()
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics,
    ...(scribe ? { scribe } : {})
  })
  renderWithTheme(
    <I18nProvider lang={options.lang ?? 'en'}>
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

/** The input a test id names, or the one inside what it names. */
const inputOf = (testId: string): HTMLInputElement | HTMLSelectElement => {
  const element = screen.getByTestId(testId)
  const input = element.matches('input, select')
    ? element
    : element.querySelector('input, select')
  if (!(
    input instanceof HTMLInputElement || input instanceof HTMLSelectElement
  ))
    throw new Error(`no input in ${testId}`)
  return input
}

const theSwitch = async (): Promise<HTMLInputElement> => {
  await screen.findByTestId('toggle-auto-translate')
  const input = inputOf('toggle-auto-translate')
  if (!(input instanceof HTMLInputElement)) throw new Error('no switch')
  return input
}

const theLanguage = (): HTMLInputElement | HTMLSelectElement =>
  inputOf('auto-translate-language')

/** Picks a language in the select, as a pointer does. */
const pickLanguage = async (
  prompt: ScribePrompt,
  label: string
): Promise<void> => {
  const input = theLanguage()
  if (input instanceof HTMLSelectElement) {
    fireEvent.change(input, { target: { value: prompt } })
    return
  }
  const combobox = input.parentElement?.querySelector('[role="combobox"]')
  if (!combobox) throw new Error('no combobox for the language')
  fireEvent.mouseDown(combobox)
  // The eight languages of the Scribe, in the order of its menu
  expect(
    (await screen.findAllByRole('option')).map(option => option.textContent)
  ).toEqual([
    'French',
    'English',
    'Russian',
    'Vietnamese',
    'German',
    'Spanish',
    'Italian',
    'Mongolian'
  ])
  fireEvent.click(await screen.findByRole('option', { name: label }))
}

describe('the automatic translation in Settings › Appearance', () => {
  // Hidden while off, not greyed out (D646)
  it('is off by default, with neither its language nor its help shown', async () => {
    renderSettings()
    expect((await theSwitch()).checked).toBe(false)
    expect(screen.queryByTestId('auto-translate-language')).toBeNull()
    expect(screen.queryByText(HELP)).toBeNull()
  })

  it('turning it on translates into the language of the screen, English here', async () => {
    const { repository, analytics } = renderSettings({ lang: 'en' })

    fireEvent.click(await theSwitch())

    await waitFor(async () => {
      expect(await repository.fetchAutoTranslate()).toBe('translate-english')
    })
    await waitFor(() => {
      expect(screen.queryByTestId('auto-translate-language')).not.toBeNull()
    })
    expect(theLanguage().disabled).toBe(false)
    expect(theLanguage().value).toBe('translate-english')
    // Read in the select alone: « English » also names the language of the app
    expect(
      theLanguage().parentElement?.querySelector('[role="combobox"]')
        ?.textContent
    ).toBe('English')
    expect(screen.getByText(HELP)).toBeTruthy()
    expect(analytics.events).toContainEqual({
      name: 'auto_translate_changed',
      prompt: 'translate-english',
      input: 'pointer'
    })
  })

  it.each<[SupportedLanguage, ScribePrompt]>([
    ['fr', 'translate-french'],
    ['de', 'translate-german'],
    ['es', 'translate-spanish'],
    ['it', 'translate-italian'],
    ['ru', 'translate-russian'],
    ['vi', 'translate-vietnamese']
  ])(
    'turning it on with the screen in %s translates into that language',
    async (lang, prompt) => {
      const { repository } = renderSettings({ lang })
      fireEvent.click(await theSwitch())
      await waitFor(async () => {
        expect(await repository.fetchAutoTranslate()).toBe(prompt)
      })
    }
  )

  it('shows the language saved, switch on', async () => {
    renderSettings({ saved: 'translate-russian' })
    await waitFor(async () => {
      expect((await theSwitch()).checked).toBe(true)
    })
    expect(theLanguage().disabled).toBe(false)
    expect(theLanguage().value).toBe('translate-russian')
    expect(screen.getByText(HELP)).toBeTruthy()
  })

  it('offers the eight languages of the Scribe and saves the one picked', async () => {
    const { repository } = renderSettings({ saved: 'translate-english' })
    await waitFor(async () => {
      expect((await theSwitch()).checked).toBe(true)
    })

    // Mongolian has no screen of its own: picked here only
    await pickLanguage('translate-mongolian', 'Mongolian')

    await waitFor(async () => {
      expect(await repository.fetchAutoTranslate()).toBe('translate-mongolian')
    })
    const input = theLanguage()
    if (input instanceof HTMLSelectElement) {
      expect([...input.options].map(option => option.value)).toEqual([
        'translate-french',
        'translate-english',
        'translate-russian',
        'translate-vietnamese',
        'translate-german',
        'translate-spanish',
        'translate-italian',
        'translate-mongolian'
      ])
    }
  })

  it('turning it off stops it and hides the language and its help again', async () => {
    const { repository } = renderSettings({ saved: 'translate-french' })
    const toggle = await theSwitch()
    await waitFor(() => {
      expect(toggle.checked).toBe(true)
    })

    fireEvent.click(toggle)

    await waitFor(async () => {
      expect(await repository.fetchAutoTranslate()).toBeNull()
    })
    await waitFor(() => {
      expect(screen.queryByTestId('auto-translate-language')).toBeNull()
    })
    expect(screen.queryByText(HELP)).toBeNull()
    expect((await theSwitch()).checked).toBe(false)
  })

  it('stays off when the server refuses the save, and can be tried again', async () => {
    const { repository } = renderSettings()
    repository.saveAutoTranslate = () =>
      Promise.resolve({ ok: false, error: 'request_failed' })

    fireEvent.click(await theSwitch())

    await waitFor(async () => {
      const toggle = await theSwitch()
      expect(toggle.disabled).toBe(false)
      expect(toggle.checked).toBe(false)
    })
    expect(await repository.fetchAutoTranslate()).toBeNull()
    expect(screen.queryByTestId('auto-translate-language')).toBeNull()
  })

  // The Scribe is named in the title of the setting (Clément, 2026-11-26)
  it.each<[SupportedLanguage, string]>([
    ['en', 'Automatic translation by Scribe'],
    ['fr', 'Traduction automatique par Scribe']
  ])('is titled after the Scribe (%s)', async (lang, title) => {
    renderSettings({ lang })
    await theSwitch()
    expect(screen.getByRole('heading', { name: title })).toBeTruthy()
  })

  it('is not offered where the workplace has no Scribe', async () => {
    renderSettings({ scribe: null })
    // The page is drawn: its other settings are there
    expect(await screen.findByTestId('toggle-autoplay')).toBeTruthy()
    expect(screen.queryByTestId('toggle-auto-translate')).toBeNull()
    expect(screen.queryByRole('heading', { name: /scribe/i })).toBeNull()
    expect(screen.queryByTestId('auto-translate-language')).toBeNull()
    expect(screen.queryByText(HELP)).toBeNull()
  })

  // An error stays until closed, with a way to close it (D374, D636)
  describe('when the save fails', () => {
    const FAILED = 'The automatic translation could not be saved. Try again.'

    async function wait(ms: number): Promise<void> {
      await act(async () => {
        await jest.advanceTimersByTimeAsync(ms)
      })
      await act(async () => {
        await jest.advanceTimersByTimeAsync(0)
      })
    }

    async function failToSave(): Promise<void> {
      const { repository } = renderSettings()
      repository.saveAutoTranslate = () =>
        Promise.resolve({ ok: false, error: 'request_failed' })
      await wait(0)
      fireEvent.click(await theSwitch())
      await wait(300)
    }

    beforeEach(() => {
      jest.useFakeTimers()
    })
    afterEach(() => {
      jest.useRealTimers()
    })

    it('says the translation could not be saved, and it stays until closed', async () => {
      await failToSave()
      expect(screen.queryByText(FAILED)).not.toBe(null)
      await wait(60_000)
      expect(screen.queryByText(FAILED)).not.toBe(null)
    })

    it('its Close button closes it', async () => {
      await failToSave()
      fireEvent.click(screen.getByRole('button', { name: 'Close' }))
      await wait(300)
      expect(screen.queryByText(FAILED)).toBe(null)
    })
  })
})

/** Whether `first` comes before `second` in the page, as read from the top. */
const isBefore = (first: HTMLElement, second: HTMLElement): boolean =>
  (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) !==
  0

// The order of Settings › Appearance (Clément, 2026-11-09, D646)
describe('the order of Settings › Appearance', () => {
  it('starts with the Language, before the Theme', async () => {
    renderSettings()
    const language = await screen.findByTestId('language')
    expect(isBefore(language, screen.getByTestId('theme-system'))).toBe(true)
    // The first title of the page is that of the language
    const [first] = screen.getAllByRole('heading')
    expect(first?.textContent).toBe('Language')
  })

  it('puts « Play animated images » right under the switch of the automatic translation, out of the density', async () => {
    renderSettings()
    const translate = await theSwitch()
    const autoplay = inputOf('toggle-autoplay')
    expect(isBefore(translate, autoplay)).toBe(true)
    expect(isBefore(autoplay, screen.getByTestId('density-comfortable'))).toBe(
      true
    )
    expect(
      isBefore(autoplay, screen.getByRole('heading', { name: 'Layout' }))
    ).toBe(true)
  })

  it('shows the language of the translation and its help between the two switches when on', async () => {
    renderSettings({ saved: 'translate-french' })
    await waitFor(async () => {
      expect((await theSwitch()).checked).toBe(true)
    })
    const translate = await theSwitch()
    const autoplay = inputOf('toggle-autoplay')
    const language = theLanguage()
    const help = screen.getByText(HELP)
    expect(isBefore(translate, language)).toBe(true)
    expect(isBefore(language, autoplay)).toBe(true)
    expect(isBefore(help, autoplay)).toBe(true)
  })

  it('keeps « Play animated images » without a Scribe, before the density', async () => {
    renderSettings({ scribe: null })
    const autoplay = await screen.findByTestId('toggle-autoplay')
    expect(isBefore(autoplay, screen.getByTestId('density-comfortable'))).toBe(
      true
    )
  })

  it('has no « Do not disturb » switch: it moved to the bell of the room list', async () => {
    renderSettings()
    await theSwitch()
    expect(screen.queryByTestId('toggle-do_not_disturb')).toBeNull()
    expect(screen.queryByRole('switch', { name: /Do not disturb/ })).toBeNull()
  })
})
