/** @jest-environment jsdom */
// « Create a document » in the menu of a message, and the links to Twake Docs
// (TWAKE_DOCS_URL): the cozy-stack intents CREATE (the text selected in the
// message when the menu opened, else the message, and a link back to it)
// then OPEN of the document made, in one dialog of Chat; a plain click on a
// link `<docs>/docs/<id>` opens the intent OPEN. Docs is played by the test
// through the port `DocsIntents`.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from '@testing-library/react'

import { TwakeMuiThemeProvider } from '@linagora/twake-mui'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { ACCESSIBLE_THEME } from '@/app/theme'
import {
  type CreatedDoc,
  type DocsDraft,
  type DocsEvents,
  type DocsIntents
} from '@/application/ports/DocsIntents'
import { type RoomInfo } from '@/domain/message'
import { messageLink } from '@/domain/permalink'
import { aMessage, aRoom } from '@/test/builders'
import { hoverOn } from '@/test/engageMessage'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { stubMediaBrowser } from '@/test/renderInChatApp'
import { stubTabs } from '@/test/stubTabs'
import { withToasts } from '@/test/withToasts'

import { ChatPane } from './ChatPane'
import { ChatAppProvider } from './chatAppContext'

// react-router ships as ES modules only
jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/', search: '', state: null, key: 'k' }),
  useNavigate: () => () => undefined,
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useMatch: () => null,
  useParams: () => ({}),
  useNavigationType: () => 'POP',
  NavigationType: { Replace: 'REPLACE', Pop: 'POP', Push: 'PUSH' }
}))

const ME = '@me:twake.test'
const BOB = '@bob:twake.test'
const ROOM = '!room:twake.test'
const DOCS = 'https://docs.twake.test'
const ID = '0b9f2c1e-7a3d-4c55-9e01-5d2f6a8b1c34'
const LINK = `${DOCS}/docs/${ID}/`
const CREATE = 'Create a document'
const TEXT = 'Plan of the week\nMonday: review'

const info: RoomInfo = {
  roomId: ROOM,
  name: 'General',
  avatarUrl: null,
  memberCount: 2,
  description: null,
  shareAlias: null,
  notificationLevel: 'all'
}

/** Twake Docs as the port shows it: what Chat asked for, and its answers. */
class StubDocs implements DocsIntents {
  readonly created: { container: HTMLElement; draft: DocsDraft }[] = []
  readonly opened: { container: HTMLElement; url: string }[] = []
  stopCount = 0
  signInCount = 0
  #isSignedIn: boolean
  #events: DocsEvents | null = null
  #endCreate: (doc: CreatedDoc | null) => void = () => undefined
  #failCreate: (error: Error) => void = () => undefined
  #endOpen: () => void = () => undefined
  #failOpen: (error: Error) => void = () => undefined

  constructor(isSignedIn = true) {
    this.#isSignedIn = isSignedIn
  }

  isSignedIn(): boolean {
    return this.#isSignedIn
  }

  signIn(): Promise<void> {
    this.signInCount += 1
    this.#isSignedIn = true
    return Promise.resolve()
  }

  create(
    container: HTMLElement,
    draft: DocsDraft,
    events: DocsEvents
  ): Promise<CreatedDoc | null> {
    this.created.push({ container, draft })
    this.#events = events
    return new Promise((resolve, reject) => {
      this.#endCreate = resolve
      this.#failCreate = reject
    })
  }

  open(container: HTMLElement, url: string, events: DocsEvents): Promise<void> {
    this.opened.push({ container, url })
    this.#events = events
    return new Promise((resolve, reject) => {
      this.#endOpen = resolve
      this.#failOpen = reject
    })
  }

  stop(): void {
    this.stopCount += 1
  }

  ready(): void {
    this.#events?.onReady()
  }

  hideCross(): void {
    this.#events?.onHideCross()
  }

  /** Docs made the document. */
  made(doc: CreatedDoc | null): void {
    this.#endCreate(doc)
  }

  /** Docs closed its page by itself. */
  closes(): void {
    this.#endOpen()
  }

  failsToCreate(): void {
    this.#failCreate(new Error('not_ready'))
  }

  failsToOpen(): void {
    this.#failOpen(new Error('not_ready'))
  }
}

interface Seed {
  /** TWAKE_DOCS_URL; null: unset. */
  docsUrl?: string | null
  /** Twake Docs in Chat; null: no stack of the workplace. */
  docs?: StubDocs | null
  text?: string
}

function renderPane(seed: Seed = {}): StubDocs {
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM, name: 'General' })],
    infos: [info],
    messages: {
      [ROOM]: [
        aMessage({
          id: '$m',
          senderId: BOB,
          senderName: 'Bob',
          text: seed.text ?? TEXT
        })
      ]
    }
  })
  repository.syncState = 'ready'
  const docs = seed.docs === undefined ? new StubDocs() : seed.docs
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(ME),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    ...(docs && { docs })
  })
  render(
    <TwakeMuiThemeProvider themeOptions={ACCESSIBLE_THEME}>
      <I18nProvider lang="en">
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <ChatAppProvider
            value={{
              app,
              accountKey: ME,
              userId: ME,
              twakeDocsUrl: seed.docsUrl === undefined ? DOCS : seed.docsUrl
            }}
          >
            {withToasts(
              <ChatPane
                roomId={ROOM}
                isInfoOpen={false}
                onToggleInfo={() => undefined}
                onSearch={() => undefined}
                onOpenThread={() => undefined}
                onOpenProfile={() => undefined}
                focusEventId={null}
                isListFolded={false}
                onToggleList={() => undefined}
                isEmbedded={false}
              />
            )}
          </ChatAppProvider>
        </QueryClientProvider>
      </I18nProvider>
    </TwakeMuiThemeProvider>
  )
  return docs ?? new StubDocs()
}

const settle = (): Promise<void> =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 50))
  })

/** The menu of the « … » of the message, open. */
async function openMenu(): Promise<void> {
  hoverOn(await screen.findByTestId('message'))
  const more = await screen.findByTestId('message-more')
  await settle()
  fireEvent.pointerDown(more)
  fireEvent.click(more, { detail: 1 })
  await screen.findByRole('menuitem', { name: 'Copy message link' })
}

const items = (): HTMLElement[] =>
  screen.queryAllByRole('menuitem', { name: CREATE })

async function chooseCreate(): Promise<void> {
  await openMenu()
  fireEvent.click(screen.getByRole('menuitem', { name: CREATE }), { detail: 1 })
}

const fromDocs = (step: () => void): Promise<void> =>
  act(async () => {
    step()
    await Promise.resolve()
  })

/** Selects `text` inside the body of the message. */
function select(text: string): void {
  const body = within(screen.getByTestId('message')).getByText(
    (_content, element) =>
      element?.children.length === 0 && element.textContent === TEXT
  )
  const node = body.firstChild
  if (!node) throw new Error('No text to select')
  const start = TEXT.indexOf(text)
  const range = document.createRange()
  range.setStart(node, start)
  range.setEnd(node, start + text.length)
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
}

describe('« Create a document » on a message', () => {
  beforeEach(() => {
    stubMediaBrowser()
    Element.prototype.scrollIntoView = () => undefined
  })

  afterEach(() => {
    window.getSelection()?.removeAllRanges()
    jest.restoreAllMocks()
  })

  it('is offered with Twake Docs', async () => {
    renderPane()

    await openMenu()

    expect(items()).toHaveLength(1)
    expect(items()[0]?.dataset.testid).toBe('message-create-document')
  })

  it.each([
    ['TWAKE_DOCS_URL', { docsUrl: null }],
    ['the stack of the workplace', { docs: null }],
    ['text', { text: '   ' }]
  ] as const)('is not offered without %s', async (_name, seed) => {
    renderPane(seed)

    await openMenu()

    expect(items()).toHaveLength(0)
  })

  it('asks Docs to make a document of the message: its first line as the title, then a link back to it', async () => {
    const docs = renderPane()

    await chooseCreate()

    const dialog = await screen.findByRole('dialog', { name: CREATE })
    const asked = await waitFor(() => {
      const last = docs.created.at(0)
      if (!last) throw new Error('No document asked for yet')
      return last
    })
    expect(dialog.contains(asked.container)).toBe(true)
    expect(asked.draft).toEqual({
      title: 'Plan of the week',
      content: `${TEXT}\n\n[From a message in Twake Chat](${messageLink(window.location.origin, ROOM, '$m')})`
    })
  })

  it('takes the text selected in the message when its menu opened, never the rest', async () => {
    const docs = renderPane()
    hoverOn(await screen.findByTestId('message'))
    await settle()
    select('review')

    await chooseCreate()

    await waitFor(() => {
      expect(docs.created).toHaveLength(1)
    })
    expect(docs.created[0]?.draft.title).toBe('review')
    expect(docs.created[0]?.draft.content).toMatch(/^review\n\n\[From a/)
  })

  it('takes the whole message when the selection is outside it', async () => {
    const docs = renderPane()
    const outside = document.createElement('p')
    outside.textContent = 'Elsewhere on the page'
    document.body.append(outside)
    const range = document.createRange()
    range.selectNodeContents(outside)
    window.getSelection()?.addRange(range)

    await chooseCreate()

    await waitFor(() => {
      expect(docs.created).toHaveLength(1)
    })
    expect(docs.created[0]?.draft.title).toBe('Plan of the week')
    outside.remove()
  })

  it('shows Chat’s own close button until Docs draws one, then opens the document made in the same dialog', async () => {
    const docs = renderPane()
    await chooseCreate()
    await screen.findByRole('dialog', { name: CREATE })
    await waitFor(() => {
      expect(docs.created).toHaveLength(1)
    })
    expect(screen.getByTestId('docs-close')).toBeTruthy()
    await fromDocs(() => {
      docs.ready()
      docs.hideCross()
    })
    expect(screen.queryByTestId('docs-close')).toBeNull()

    await fromDocs(() => {
      docs.made({ id: ID, url: LINK })
    })

    await waitFor(() => {
      expect(docs.opened).toHaveLength(1)
    })
    expect(docs.opened[0]?.url).toBe(LINK)
    expect(screen.getByRole('dialog', { name: 'Twake Docs' })).toBeTruthy()
    // Chat’s cross is the way out of an opened document, whatever Docs said
    // of the page before
    expect(screen.getByTestId('docs-close')).toBeTruthy()
    expect(
      screen
        .getByTestId('docs-picker')
        .contains(docs.opened[0]?.container ?? null)
    ).toBe(true)
  })

  it('covers the document opened with the bar again until Docs says it shows', async () => {
    const docs = renderPane()
    await chooseCreate()
    await waitFor(() => {
      expect(docs.created).toHaveLength(1)
    })
    await fromDocs(() => {
      docs.ready()
    })
    expect(screen.queryByRole('progressbar')).toBeNull()

    await fromDocs(() => {
      docs.made({ id: ID, url: LINK })
    })

    await waitFor(() => {
      expect(docs.opened).toHaveLength(1)
    })
    expect(screen.getByRole('progressbar')).toBeTruthy()
  })

  it('closes without opening anything when Docs made no document', async () => {
    const docs = renderPane()
    await chooseCreate()
    await waitFor(() => {
      expect(docs.created).toHaveLength(1)
    })

    await fromDocs(() => {
      docs.made(null)
    })

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(docs.opened).toHaveLength(0)
  })

  it('says so in a toast when Docs cannot make the document', async () => {
    const docs = renderPane()
    await chooseCreate()
    await waitFor(() => {
      expect(docs.created).toHaveLength(1)
    })

    await fromDocs(() => {
      docs.failsToCreate()
    })

    expect(await screen.findByTestId('docs-create-failed')).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('signs in to the Twake SSO first when the page is not', async () => {
    const docs = renderPane({ docs: new StubDocs(false) })

    await chooseCreate()

    await waitFor(() => {
      expect(docs.created).toHaveLength(1)
    })
    expect(docs.signInCount).toBe(1)
  })
})

describe('a link to Twake Docs in a message', () => {
  beforeEach(() => {
    stubMediaBrowser()
    Element.prototype.scrollIntoView = () => undefined
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  const link = async (): Promise<HTMLElement> =>
    screen.findByRole('link', { name: LINK })

  it('opens in Docs, in the dialog, on a plain click, and is not followed', async () => {
    const docs = renderPane({ text: `Read ${LINK}` })

    const notPrevented = fireEvent.click(await link(), { button: 0 })

    expect(notPrevented).toBe(false)
    await screen.findByRole('dialog', { name: 'Twake Docs' })
    await waitFor(() => {
      expect(docs.opened).toHaveLength(1)
    })
    expect(docs.opened[0]?.url).toBe(LINK)
    expect(screen.getByTestId('docs-close')).toBeTruthy()
  })

  it.each([
    ['ctrl', { ctrlKey: true }],
    ['meta', { metaKey: true }]
  ])('keeps the browser behaviour on a %s click', async (_name, modifier) => {
    const docs = renderPane({ text: `Read ${LINK}` })

    const notPrevented = fireEvent.click(await link(), modifier)

    expect(notPrevented).toBe(true)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(docs.opened).toHaveLength(0)
  })

  it('leaves a link to another page of Docs, or of another site, alone', async () => {
    const other = `${DOCS}/settings/`
    const docs = renderPane({
      text: `Read ${other} and https://elsewhere.test/docs/${ID}/`
    })

    const notPrevented = fireEvent.click(
      await screen.findByRole('link', { name: other })
    )

    expect(notPrevented).toBe(true)
    expect(docs.opened).toHaveLength(0)
  })

  it('leaves every link alone without TWAKE_DOCS_URL', async () => {
    const docs = renderPane({ text: `Read ${LINK}`, docsUrl: null })

    const notPrevented = fireEvent.click(await link())

    expect(notPrevented).toBe(true)
    expect(docs.opened).toHaveLength(0)
  })

  it('opens in a new tab when Docs cannot show it', async () => {
    const tabs = stubTabs()
    const docs = renderPane({ text: `Read ${LINK}` })
    fireEvent.click(await link())
    await waitFor(() => {
      expect(docs.opened).toHaveLength(1)
    })

    await fromDocs(() => {
      docs.failsToOpen()
    })

    expect(tabs.opened()).toEqual([LINK])
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('offers the link on a toast when the browser refuses the tab', async () => {
    stubTabs(true)
    const docs = renderPane({ text: `Read ${LINK}` })
    fireEvent.click(await link())
    await waitFor(() => {
      expect(docs.opened).toHaveLength(1)
    })

    await fromDocs(() => {
      docs.failsToOpen()
    })

    const open = await screen.findByTestId('docs-open-docs')
    expect(open.getAttribute('href')).toBe(LINK)
    expect(screen.getByTestId('docs-tab-refused')).toBeTruthy()
  })

  it('closes with Chat’s cross, the page of Docs removed', async () => {
    const docs = renderPane({ text: `Read ${LINK}` })
    fireEvent.click(await link())
    await screen.findByRole('dialog', { name: 'Twake Docs' })

    fireEvent.click(screen.getByTestId('docs-close'))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    expect(docs.stopCount).toBeGreaterThan(0)
  })

  it('closes when Docs ends its page by itself', async () => {
    const docs = renderPane({ text: `Read ${LINK}` })
    fireEvent.click(await link())
    await waitFor(() => {
      expect(docs.opened).toHaveLength(1)
    })

    await fromDocs(() => {
      docs.closes()
    })

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
  })
})
