/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within
} from '@testing-library/react'
import { useState, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { Assistant, Icon } from '@linagora/twake-icons'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { type SupportedLanguage } from '@/app/languages'
import { type Scribe } from '@/application/ports/Scribe'
import { type Message } from '@/domain/message'
import { type Room } from '@/domain/room'
import { type ScribePrompt } from '@/domain/scribe'
import { aMessage, aRoom } from '@/test/builders'
import { hoverOn } from '@/test/engageMessage'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme, themed } from '@/test/renderWithTheme'

import { MessageItem } from './MessageItem'
import { ChatAppProvider } from './chatAppContext'
import { roomListQuery } from './queries'
import { useMessageActions } from './useMessageActions'

// react-router 8 is ES modules only, which Jest cannot run as CommonJS
jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useSearchParams: () => [new URLSearchParams(), () => undefined]
}))
jest.mock('./useMyBot', () => ({
  assistantRoomKey: () => ['assistant'],
  useMyBot: () => null,
  useIsMyAssistant: () => ({ isRoom: () => false, isUser: () => false })
}))
jest.mock('@/app/embedSignIn', () => ({ isEmbedded: () => false }))

const ROOM = '!room:twake.app'
const ACCOUNT = '@me:twake.app'
const ORIGINAL = 'Bonjour à tous, on se voit demain ?'
const RUSSIAN = 'Всем привет, увидимся завтра?'

// Where the Scribe is named (Clément, 2026-11-26): the entry of the menu, the
// tip and the name of the mark, the line shown while it works
const TRANSLATE = 'Translate with Scribe'
const MARK = 'Translated by Scribe · Show original'
const WORKING = 'Scribe is translating…'
// The way back to the translation, after « Original » (2026-11-27): the word
// « Translate », its name and tip starting with it (WCAG 2.5.3)
const AGAIN = 'Translate · Show translation by Scribe'

beforeAll(() => {
  // jsdom has no media queries (autoplay, reduced motion): none matches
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

interface FakeScribe extends Scribe {
  asked: { roomId: string; prompt: ScribePrompt; text: string }[]
  signIns: number
}

/** The Scribe of the stack: answers `answer`, signed in unless said. */
const aScribe = (
  options: {
    answer?: () => Promise<string>
    isSignedIn?: boolean
    signInWorks?: boolean
  } = {}
): FakeScribe => {
  let isSignedIn = options.isSignedIn ?? true
  const scribe: FakeScribe = {
    asked: [],
    signIns: 0,
    host: () => 'stack.example',
    isSignedIn: () => isSignedIn,
    signIn: () => {
      scribe.signIns += 1
      if (options.signInWorks ?? true) isSignedIn = true
      return Promise.resolve()
    },
    rewrite: (roomId, prompt, text) => {
      scribe.asked.push({ roomId, prompt, text })
      return options.answer ? options.answer() : Promise.resolve(RUSSIAN)
    }
  }
  return scribe
}

/** A conversation as the room shows it: its messages, and its problem line. */
function Conversation({
  messages
}: {
  messages: readonly Message[]
}): ReactElement {
  const [problem, setProblem] = useState<string | null>(null)
  const { actionsFor, dialog } = useMessageActions(
    ROOM,
    setProblem,
    () => Promise.resolve(undefined),
    true,
    ROOM
  )
  return (
    <>
      {problem ? <p role="alert">{problem}</p> : null}
      {messages.map(message => (
        <MessageItem
          key={message.id}
          roomId={ROOM}
          message={message}
          isFirstOfGroup
          isLastOfGroup
          actions={actionsFor(message)}
        />
      ))}
      {dialog}
    </>
  )
}

const renderConversation = async (
  options: {
    room?: Partial<Room>
    messages?: readonly Message[]
    scribe?: FakeScribe | null
    lang?: SupportedLanguage
  } = {}
): Promise<{
  scribe: FakeScribe | null
  repository: InMemoryChatRepository
  analytics: InMemoryAnalytics
  /** The messages are now these, as an edit brings them. */
  receive: (messages: readonly Message[]) => void
}> => {
  const scribe = options.scribe === undefined ? aScribe() : options.scribe
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM, ...options.room })]
  })
  const analytics = new InMemoryAnalytics()
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics,
    ...(scribe ? { scribe } : {})
  })
  const client = new QueryClient()
  // The room is known before the menu opens: what it offers is settled
  await client.query(roomListQuery(app, ACCOUNT))
  const tree = (messages: readonly Message[]): ReactElement => (
    <I18nProvider lang={options.lang ?? 'en'}>
      <QueryClientProvider client={client}>
        <ChatAppProvider value={{ app, accountKey: ACCOUNT, userId: ACCOUNT }}>
          <Conversation messages={messages} />
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
  const { rerender } = renderWithTheme(
    tree(options.messages ?? [aMessage({ text: ORIGINAL })])
  )
  return {
    scribe,
    repository,
    analytics,
    receive: messages => {
      rerender(themed(tree(messages)))
    }
  }
}

/** The « … » of the first message, as a pointer opens it. */
const openMenu = (at = 0): void => {
  const message = screen.getAllByTestId('message')[at]
  if (!message) throw new Error(`no message ${String(at)}`)
  // The toolbar is mounted for the message the pointer is on
  hoverOn(message)
  fireEvent.click(
    within(message).getByRole('button', { name: 'Message actions' })
  )
}

const translateInto = async (language: string, at = 0): Promise<void> => {
  openMenu(at)
  fireEvent.click(await screen.findByRole('menuitem', { name: 'AI' }))
  fireEvent.click(await screen.findByRole('menuitem', { name: TRANSLATE }))
  fireEvent.click(await screen.findByRole('menuitem', { name: language }))
}

/** Drawn in italics: the element, or what holds it inside its bubble. */
const isItalic = (element: HTMLElement): boolean => {
  for (
    let node: HTMLElement | null = element;
    node && node.dataset.testid !== 'message';
    node = node.parentElement
  ) {
    if (node.tagName === 'EM' || node.tagName === 'I') return true
    if (getComputedStyle(node).fontStyle === 'italic') return true
  }
  return false
}

/** The mark of a translated bubble: its one button back to the original. */
const originalButtons = (): HTMLElement[] =>
  screen.queryAllByRole('button', { name: MARK })

/** The time of the one bubble, as written (« 1:00 AM », « 01:00 »). */
const timeText = (): Text => {
  const walker = document.createTreeWalker(
    screen.getByTestId('message'),
    NodeFilter.SHOW_TEXT
  )
  for (let node = walker.nextNode(); node; node = walker.nextNode())
    if (/^\d{1,2}:\d{2}/.test(node.textContent ?? '')) return node as Text
  throw new Error('no time in the bubble')
}

// `hidden`: jsdom lays nothing out, so a tip may be told its button is off
// screen; whether it is drawn is checked by the e2e. The theme opens a tip
// after a second of hover or focus: waited for longer than that
const tooltip = (): Promise<HTMLElement> =>
  screen.findByRole('tooltip', { hidden: true }, { timeout: 3000 })

/** What an svg draws, whatever its size and the attributes of its root. */
const drawingOf = (svg: string): string =>
  svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '')

/** No way back to a translation: neither its button nor its word. */
const expectNoTranslateAgain = (): void => {
  expect(screen.queryByTestId('message-show-translation')).toBeNull()
  expect(screen.queryByRole('button', { name: AGAIN })).toBeNull()
  expect(screen.queryByText('Translate')).toBeNull()
}

/** Translated into Russian, then « Original » pressed. */
const backToOriginal = async (): Promise<HTMLElement> => {
  await translateInto('Russian')
  await screen.findByText(RUSSIAN)
  fireEvent.click(screen.getByRole('button', { name: MARK }))
  return screen.findByRole('button', { name: AGAIN })
}

const comesBefore = (first: Node, second: Node): boolean =>
  Boolean(
    first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING
  )

describe('the Scribe translates a message for the reader alone', () => {
  // The first render of the app, its menu and its submenu costs several
  // seconds under the full parallel run: paid here, outside each test's 5 s
  beforeAll(async () => {
    await renderConversation()
    openMenu()
    fireEvent.click(await screen.findByRole('menuitem', { name: 'AI' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: TRANSLATE }))
    await screen.findByRole('menuitem', { name: 'French' })
    cleanup()
  }, 30_000)

  it('offers « Translate with Scribe » with the eight languages of the Scribe on a message of someone else', async () => {
    await renderConversation()
    openMenu()
    fireEvent.click(await screen.findByRole('menuitem', { name: 'AI' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: TRANSLATE }))
    for (const language of [
      'French',
      'English',
      'Russian',
      'Vietnamese',
      'German',
      'Spanish',
      'Italian',
      'Mongolian'
    ])
      expect(
        await screen.findByRole('menuitem', { name: language })
      ).toBeTruthy()
  })

  it('offers it in an encrypted channel whose owner turned the Scribe on (D215)', async () => {
    await renderConversation({ room: { isEncrypted: true, scribeOn: true } })
    openMenu()
    fireEvent.click(await screen.findByRole('menuitem', { name: 'AI' }))
    expect(
      await screen.findByRole('menuitem', { name: TRANSLATE })
    ).toBeTruthy()
  })

  it.each<[string, { room?: Partial<Room>; message?: Partial<Message> }]>([
    ['on a message of the user', { message: { isOwn: true } }],
    ['on a message without text', { message: { text: '' } }],
    [
      'on a message that cannot be decrypted',
      { message: { undecryptable: 'missing_keys' } }
    ],
    ['on a notice', { message: { notice: 'unsupported' } }],
    [
      'in an encrypted direct conversation (D215)',
      { room: { kind: 'direct', isEncrypted: true, scribeOn: true } }
    ],
    [
      'in an encrypted channel whose owner left the Scribe off (D215)',
      { room: { isEncrypted: true } }
    ]
  ])('offers no « Translate » %s', async (_case, { room, message }) => {
    await renderConversation({
      ...(room ? { room } : {}),
      messages: [aMessage({ text: ORIGINAL, ...message })]
    })
    openMenu()
    // The menu is open: its other items are there
    expect(
      await screen.findByRole('menu', { name: 'Message actions' })
    ).toBeTruthy()
    expect(screen.queryByRole('menuitem', { name: /translate/i })).toBeNull()
    expect(screen.queryByRole('menuitem', { name: 'AI' })).toBeNull()
  })

  it('offers no « Translate » without the Scribe of a Twake workplace', async () => {
    await renderConversation({ scribe: null })
    openMenu()
    expect(
      await screen.findByRole('menu', { name: 'Message actions' })
    ).toBeTruthy()
    expect(screen.queryByRole('menuitem', { name: /translate/i })).toBeNull()
    expect(screen.queryByRole('menuitem', { name: 'AI' })).toBeNull()
  })

  it('shows the Russian of the message in place of the text', async () => {
    const { scribe } = await renderConversation()
    await translateInto('Russian')

    expect(await screen.findByText(RUSSIAN)).toBeTruthy()
    expect(scribe?.asked).toEqual([
      { roomId: ROOM, prompt: 'translate-russian', text: ORIGINAL }
    ])
    // In place of the text, not beside it
    expect(screen.queryByText(ORIGINAL)).toBeNull()
  })

  // Clément, 2026-11-26 (updates D588): upright, as any message
  it('writes the translation upright, not in italics', async () => {
    await renderConversation()
    await translateInto('Russian')

    expect(isItalic(await screen.findByText(RUSSIAN))).toBe(false)
  })

  it('writes no « Translated by Scribe » in the bubble', async () => {
    await renderConversation()
    await translateInto('Russian')
    await screen.findByText(RUSSIAN)

    // The Scribe is named in the tip of the mark, never in the text read
    expect(screen.getByTestId('message').textContent).not.toContain('Scribe')
  })

  it('marks the translated message just before its time: an icon and « Original », one button named « Translated by Scribe · Show original »', async () => {
    await renderConversation()
    await translateInto('Russian')
    const translation = await screen.findByText(RUSSIAN)

    expect(originalButtons()).toHaveLength(1)
    const mark = screen.getByRole('button', { name: MARK })
    // What is read on it: the one word, after its icon
    expect(mark.textContent).toBe('Original')
    const icon = mark.querySelector('svg')
    expect(icon).not.toBeNull()
    const word = [...mark.querySelectorAll('*'), mark]
      .flatMap(element => [...element.childNodes])
      .find(node => node.nodeType === Node.TEXT_NODE)
    expect(comesBefore(icon as Node, word as Node)).toBe(true)
    // In the bubble, under the translation, before the time
    expect(screen.getByTestId('message').contains(mark)).toBe(true)
    expect(comesBefore(translation, mark)).toBe(true)
    expect(comesBefore(mark, timeText())).toBe(true)
    // The id the clicks are counted under stays
    expect(screen.getByTestId('message-show-original')).toBe(mark)
  })

  // The one the composer draws on its Scribe button, not a translate glyph
  it('draws the icon of the Scribe on the mark', async () => {
    await renderConversation()
    await translateInto('Russian')
    await screen.findByText(RUSSIAN)

    const icons = screen
      .getByRole('button', { name: MARK })
      .querySelectorAll('svg')
    expect(icons).toHaveLength(1)
    expect(drawingOf(icons[0]?.outerHTML ?? '')).toBe(
      drawingOf(renderToStaticMarkup(<Icon icon={Assistant} size={14} />))
    )
  })

  it('says « Translated by Scribe · Show original » in a tooltip when the pointer is on the mark, never in a native title', async () => {
    await renderConversation()
    await translateInto('Russian')
    await screen.findByText(RUSSIAN)
    const mark = screen.getByRole('button', { name: MARK })

    expect(mark.getAttribute('title')).toBeNull()
    fireEvent.mouseOver(mark)

    expect((await tooltip()).textContent).toBe(MARK)
    expect(mark.getAttribute('title')).toBeNull()
  })

  it('says « Translated by Scribe · Show original » in a tooltip when the keyboard focuses the mark', async () => {
    await renderConversation()
    await translateInto('Russian')
    await screen.findByText(RUSSIAN)
    const mark = screen.getByRole('button', { name: MARK })

    // A key first: the focus that follows is the one of the keyboard
    fireEvent.keyDown(document.body, { key: 'Tab' })
    act(() => {
      mark.focus()
    })

    expect(document.activeElement).toBe(mark)
    expect((await tooltip()).textContent).toBe(MARK)
  })

  it('has no such mark on a message that is not translated', async () => {
    await renderConversation()

    expect(screen.getByText(ORIGINAL)).toBeTruthy()
    expect(originalButtons()).toEqual([])
    expect(screen.queryByText('Original')).toBeNull()
    expectNoTranslateAgain()
  })

  it('says « Scribe is translating… » under the original while the Scribe works', async () => {
    let answer: (text: string) => void = () => undefined
    await renderConversation({
      scribe: aScribe({
        answer: () =>
          new Promise(resolve => {
            answer = resolve
          })
      })
    })
    await translateInto('Russian')

    // Announced as a status, in the name of the Scribe
    const status = await screen.findByRole('status')
    expect(status.textContent).toBe(WORKING)
    // Under the original, which has no mark yet
    expect(comesBefore(screen.getByText(ORIGINAL), status)).toBe(true)
    expect(originalButtons()).toEqual([])
    expectNoTranslateAgain()
    answer(RUSSIAN)
    expect(await screen.findByText(RUSSIAN)).toBeTruthy()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('names the Scribe in French too: the entry, the line while it works, the mark', async () => {
    let answer: (text: string) => void = () => undefined
    await renderConversation({
      lang: 'fr',
      scribe: aScribe({
        answer: () =>
          new Promise(resolve => {
            answer = resolve
          })
      })
    })
    // The French of the app is loaded on demand: waited for
    // The toolbar is mounted for the message the pointer is on
    hoverOn(await screen.findByTestId('message'))
    fireEvent.click(
      await screen.findByRole('button', { name: 'Actions du message' })
    )
    fireEvent.click(await screen.findByRole('menuitem', { name: 'IA' }))
    fireEvent.click(
      await screen.findByRole('menuitem', { name: 'Traduire avec Scribe' })
    )
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Russe' }))

    expect((await screen.findByRole('status')).textContent).toBe(
      'Scribe traduit…'
    )
    answer(RUSSIAN)
    const mark = await screen.findByRole('button', {
      name: 'Traduit par Scribe · Voir l’original'
    })
    expect(mark.textContent).toBe('Original')
  })

  it('shows the original again on demand', async () => {
    await renderConversation()
    await translateInto('Russian')
    await screen.findByText(RUSSIAN)

    fireEvent.click(screen.getByRole('button', { name: MARK }))

    expect(await screen.findByText(ORIGINAL)).toBeTruthy()
    expect(screen.queryByText(RUSSIAN)).toBeNull()
    expect(originalButtons()).toEqual([])
  })

  it('offers « Translate » just before the time once « Original » was pressed', async () => {
    await renderConversation()
    const again = await backToOriginal()

    expect(again.textContent).toBe('Translate')
    expect(screen.getByTestId('message-show-translation')).toBe(again)
    expect(screen.getByTestId('message').contains(again)).toBe(true)
    expect(comesBefore(screen.getByText(ORIGINAL), again)).toBe(true)
    expect(comesBefore(again, timeText())).toBe(true)
  })

  it('« Translate » shows the same translation again, upright, with « Original » back, without asking the Scribe', async () => {
    const { scribe } = await renderConversation()
    fireEvent.click(await backToOriginal())

    expect(isItalic(await screen.findByText(RUSSIAN))).toBe(false)
    expect(screen.queryByText(ORIGINAL)).toBeNull()
    expect(originalButtons()).toHaveLength(1)
    expectNoTranslateAgain()
    expect(screen.queryByRole('status')).toBeNull()
    expect(scribe?.asked).toHaveLength(1)
  })

  it('goes between the original and the translation as often as wanted, asked once', async () => {
    const { scribe } = await renderConversation()
    let again = await backToOriginal()

    for (let round = 0; round < 3; round += 1) {
      fireEvent.click(again)
      expect(await screen.findByText(RUSSIAN)).toBeTruthy()
      fireEvent.click(screen.getByRole('button', { name: MARK }))
      again = await screen.findByRole('button', { name: AGAIN })
      expect(screen.getByText(ORIGINAL)).toBeTruthy()
      expect(screen.queryByText(RUSSIAN)).toBeNull()
    }
    expect(scribe?.asked).toHaveLength(1)
  })

  it('says « Translate · Show translation by Scribe » in a tooltip on the keyboard focus of « Translate », never in a native title', async () => {
    await renderConversation()
    const again = await backToOriginal()

    fireEvent.keyDown(document.body, { key: 'Tab' })
    act(() => {
      again.focus()
    })

    expect(document.activeElement).toBe(again)
    expect((await tooltip()).textContent).toBe(AGAIN)
    expect(again.getAttribute('title')).toBeNull()
  })

  it('names « Traduire » in French, the Scribe in its name', async () => {
    await renderConversation({ lang: 'fr' })
    // The toolbar is mounted for the message the pointer is on
    hoverOn(await screen.findByTestId('message'))
    fireEvent.click(
      await screen.findByRole('button', { name: 'Actions du message' })
    )
    fireEvent.click(await screen.findByRole('menuitem', { name: 'IA' }))
    fireEvent.click(
      await screen.findByRole('menuitem', { name: 'Traduire avec Scribe' })
    )
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Russe' }))
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Traduit par Scribe · Voir l’original'
      })
    )

    const again = await screen.findByRole('button', {
      name: 'Traduire · Voir la traduction de Scribe'
    })
    expect(again.textContent).toBe('Traduire')
  })

  it('after « Original », a language picked in the menu is asked and shown, and is the one « Translate » brings back', async () => {
    const GERMAN = 'Hallo zusammen, sehen wir uns morgen?'
    const answers = [RUSSIAN, GERMAN]
    const scribe = aScribe({
      answer: () => Promise.resolve(answers.shift() ?? '')
    })
    await renderConversation({ scribe })
    await backToOriginal()

    await translateInto('German')

    expect(await screen.findByText(GERMAN)).toBeTruthy()
    expect(originalButtons()).toHaveLength(1)
    expectNoTranslateAgain()
    fireEvent.click(screen.getByRole('button', { name: MARK }))
    fireEvent.click(await screen.findByRole('button', { name: AGAIN }))
    expect(await screen.findByText(GERMAN)).toBeTruthy()
    expect(screen.queryByText(RUSSIAN)).toBeNull()
    expect(scribe.asked.map(({ prompt }) => prompt)).toEqual([
      'translate-russian',
      'translate-german'
    ])
  })

  it('offers no « Translate » while a language picked after « Original » is still working', async () => {
    let calls = 0
    const scribe = aScribe({
      answer: () => {
        calls += 1
        return calls === 1
          ? Promise.resolve(RUSSIAN)
          : new Promise<string>(() => undefined)
      }
    })
    await renderConversation({ scribe })
    await backToOriginal()

    await translateInto('German')

    expect((await screen.findByRole('status')).textContent).toBe(WORKING)
    expectNoTranslateAgain()
  })

  // D832, default (3)
  it('a language picked while the translation shows, then failing: the original shows and « Translate » offers the previous translation', async () => {
    let calls = 0
    const scribe = aScribe({
      answer: () => {
        calls += 1
        return calls === 1
          ? Promise.resolve(RUSSIAN)
          : Promise.reject(new Error('503'))
      }
    })
    await renderConversation({ scribe })
    await translateInto('Russian')
    await screen.findByText(RUSSIAN)

    await translateInto('German')

    expect(await screen.findByText(/could not/i)).toBeTruthy()
    const again = await screen.findByRole('button', { name: AGAIN })
    expect(screen.getByText(ORIGINAL)).toBeTruthy()
    expect(screen.queryByText(RUSSIAN)).toBeNull()
    expect(originalButtons()).toEqual([])

    fireEvent.click(again)
    expect(await screen.findByText(RUSSIAN)).toBeTruthy()
    expect(scribe.asked).toHaveLength(2)
  })

  it.each([
    ['while the original shows', false],
    ['while the translation shows', true]
  ])(
    'a message edited %s shows its new text, without « Translate »',
    async (_case, isShownAgain) => {
      const message = aMessage({ text: ORIGINAL })
      const { receive } = await renderConversation({ messages: [message] })
      const again = await backToOriginal()
      if (isShownAgain) {
        fireEvent.click(again)
        await screen.findByText(RUSSIAN)
      }

      receive([{ ...message, text: 'Finalement jeudi', isEdited: true }])

      expect(await screen.findByText('Finalement jeudi')).toBeTruthy()
      expect(screen.queryByText(RUSSIAN)).toBeNull()
      expect(originalButtons()).toEqual([])
      expectNoTranslateAgain()
    }
  )

  it('keeps the original and says so in words when the Scribe fails', async () => {
    await renderConversation({
      scribe: aScribe({ answer: () => Promise.reject(new Error('503')) })
    })
    await translateInto('Russian')

    // The words of the Scribe that could not do it (scribe.failed)
    expect(await screen.findByText(/could not/i)).toBeTruthy()
    expect(screen.getByText(ORIGINAL)).toBeTruthy()
    expect(originalButtons()).toEqual([])
    expectNoTranslateAgain()
  })

  it('signs in to the Twake SSO first, then translates', async () => {
    const scribe = aScribe({ isSignedIn: false })
    await renderConversation({ scribe })
    await translateInto('Russian')

    expect(await screen.findByText(RUSSIAN)).toBeTruthy()
    expect(scribe.signIns).toBe(1)
    expect(scribe.asked).toHaveLength(1)
  })

  it('asks the AI nothing while the sign-in did not happen', async () => {
    const scribe = aScribe({ isSignedIn: false, signInWorks: false })
    await renderConversation({ scribe })
    await translateInto('Russian')

    await waitFor(() => {
      expect(scribe.signIns).toBe(1)
    })
    expect(scribe.asked).toEqual([])
    expect(screen.getByText(ORIGINAL)).toBeTruthy()
    expect(originalButtons()).toEqual([])
  })

  it('translates nothing when the menu of the languages is left with Escape', async () => {
    const { scribe } = await renderConversation()
    openMenu()
    fireEvent.click(await screen.findByRole('menuitem', { name: 'AI' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: TRANSLATE }))
    fireEvent.keyDown(
      await screen.findByRole('menuitem', { name: 'Russian' }),
      { key: 'Escape' }
    )

    await waitFor(() => {
      expect(screen.queryByRole('menuitem', { name: 'Russian' })).toBeNull()
    })
    expect(scribe?.asked).toEqual([])
    expect(screen.getByText(ORIGINAL)).toBeTruthy()
  })

  it('sends nothing to the room: the translation stays on this screen', async () => {
    const { repository } = await renderConversation()
    await translateInto('Russian')
    await screen.findByText(RUSSIAN)

    expect(repository.sentMessages).toEqual([])
  })

  it('translates the message picked, not its neighbours', async () => {
    await renderConversation({
      messages: [
        aMessage({ id: '$1', text: ORIGINAL }),
        aMessage({ id: '$2', text: 'Et moi aussi' })
      ]
    })
    await translateInto('Russian', 0)
    await screen.findByText(RUSSIAN)

    expect(screen.getByText('Et moi aussi')).toBeTruthy()
    expect(originalButtons()).toHaveLength(1)
  })

  it('counts each translation in the analytics', async () => {
    const { analytics } = await renderConversation()
    await translateInto('Russian')
    await screen.findByText(RUSSIAN)

    expect(analytics.events).toContainEqual({
      name: 'message_translated',
      roomId: ROOM,
      prompt: 'translate-russian',
      input: 'pointer'
    })
  })
})
