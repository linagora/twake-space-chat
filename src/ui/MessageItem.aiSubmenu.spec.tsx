/** @jest-environment jsdom */
// Clément, 2026-12-09 (second design): the menu of a message has ONE item
// « AI » (fr « IA ») in place of the AI section. It opens a submenu with the AI
// actions the room offers (Translate with Scribe, Ask my assistant, e-mail,
// task, meeting), each with its icon in the primary blue; Translate opens the
// eight languages in a second submenu. No AI action offered, no « AI » item.
// `t` answers its key.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

import { PrimaryIcon } from '@/ds/PrimaryIcon/PrimaryIcon'
import { aMessage, aRoom } from '@/test/builders'
import { hoverOn } from '@/test/engageMessage'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'
import { renderWithTheme } from '@/test/renderWithTheme'

import { MessageItem } from './MessageItem'
import { type MessageActions } from './useMessageActions'
import en from '../locales/en.json'
import fr from '../locales/fr.json'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const ROOM = '!r'
const AI = 'chat.aiSection'

const actions = (overrides: Partial<MessageActions> = {}): MessageActions => ({
  onReply: jest.fn(),
  onCopyLink: jest.fn(),
  onReact: jest.fn(),
  onRetry: jest.fn(),
  onDiscard: jest.fn(),
  isPinned: false,
  save: { isSaved: false, onToggle: jest.fn() },
  ...overrides
})

async function openMenu(given: MessageActions): Promise<void> {
  stubMediaBrowser()
  renderInChatApp(
    <MessageItem
      roomId={ROOM}
      message={aMessage({ id: '$m', text: 'hello' })}
      isFirstOfGroup
      isLastOfGroup
      actions={given}
    />,
    new InMemoryChatRepository({ rooms: [aRoom({ id: ROOM })] })
  )
  hoverOn(await screen.findByRole('article'))
  await act(async () => {
    fireEvent.click(await screen.findByTestId('message-more'), { detail: 1 })
    await Promise.resolve()
  })
  await screen.findByRole('menu')
}

/** The primary colour of the theme, as the browser computes it. */
function themePrimary(): string {
  renderWithTheme(
    <PrimaryIcon>
      <i data-testid="primary-probe" />
    </PrimaryIcon>
  )
  const colour = getComputedStyle(screen.getByTestId('primary-probe')).color
  expect(colour).not.toBe('')
  return colour
}

describe('the AI item of the menu of a message', () => {
  it('is named « AI » in English and « IA » in French', () => {
    expect(en.chat.aiSection).toBe('AI')
    expect(fr.chat.aiSection).toBe('IA')
  })

  it('is one item, named after the section, when Translate and the assistant are offered', async () => {
    await openMenu(actions({ translate: jest.fn(), onAskAssistant: jest.fn() }))

    const items = screen.getAllByRole('menuitem', { name: AI })
    expect(items).toHaveLength(1)
    expect(items[0]).toBe(screen.getByTestId('message-ai'))
  })

  it('is there when only Translate is offered', async () => {
    await openMenu(actions({ translate: jest.fn() }))

    expect(screen.getByRole('menuitem', { name: AI })).toBeTruthy()
  })

  it('is there when only the assistant is offered', async () => {
    await openMenu(actions({ onAskAssistant: jest.fn() }))

    expect(screen.getByRole('menuitem', { name: AI })).toBeTruthy()
  })

  it('is absent when neither Translate nor the assistant is offered', async () => {
    await openMenu(actions())

    expect(screen.queryByRole('menuitem', { name: AI })).toBeNull()
    expect(screen.queryByText(AI)).toBeNull()
  })

  it('leaves no titled separator, and no AI action at the first level', async () => {
    await openMenu(actions({ translate: jest.fn(), onAskAssistant: jest.fn() }))

    expect(screen.queryByRole('separator', { name: AI })).toBeNull()
    expect(screen.queryByTestId('message-translate')).toBeNull()
    expect(screen.queryByTestId('message-ask-assistant')).toBeNull()
    expect(screen.queryByTestId('assistant-email')).toBeNull()
  })

  it('sits alone in its section, between plain lines', async () => {
    await openMenu(actions({ translate: jest.fn(), onAskAssistant: jest.fn() }))

    const ai = screen.getByTestId('message-ai')
    expect(ai.previousElementSibling?.getAttribute('role')).toBe('separator')
    expect(ai.nextElementSibling?.getAttribute('role')).toBe('separator')
  })
})

describe('the rows of the AI item', () => {
  it('lists Translate, ask, e-mail, task and meeting on a press', async () => {
    await openMenu(actions({ translate: jest.fn(), onAskAssistant: jest.fn() }))

    fireEvent.click(screen.getByTestId('message-ai'))

    for (const id of [
      'message-translate',
      'message-ask-assistant',
      'assistant-email',
      'assistant-task',
      'assistant-meeting'
    ]) {
      expect(await screen.findByTestId(id)).toBeTruthy()
    }
  })

  it('opens on arrow right, the keyboard on its first row', async () => {
    await openMenu(actions({ translate: jest.fn(), onAskAssistant: jest.fn() }))
    const ai = screen.getByTestId('message-ai')
    ai.focus()

    fireEvent.keyDown(ai, { key: 'ArrowRight' })

    const translate = await screen.findByTestId('message-translate')
    await waitFor(() => {
      expect(document.activeElement).toBe(translate)
    })
  })

  it('lists only Translate when only the Scribe is offered', async () => {
    await openMenu(actions({ translate: jest.fn() }))

    fireEvent.click(screen.getByTestId('message-ai'))

    expect(await screen.findByTestId('message-translate')).toBeTruthy()
    expect(screen.queryByTestId('message-ask-assistant')).toBeNull()
    expect(screen.queryByTestId('assistant-meeting')).toBeNull()
  })

  it('lists only the assistant rows when Translate is not offered', async () => {
    await openMenu(actions({ onAskAssistant: jest.fn() }))

    fireEvent.click(screen.getByTestId('message-ai'))

    expect(await screen.findByTestId('message-ask-assistant')).toBeTruthy()
    expect(screen.queryByTestId('message-translate')).toBeNull()
  })

  it('keeps the form of Tasks in the main menu and the assistant request in the AI item (D903, D904)', async () => {
    await openMenu(
      actions({ onAskAssistant: jest.fn(), onCreateTask: jest.fn() })
    )

    expect(screen.getByTestId('message-create-task')).toBeTruthy()
    fireEvent.click(screen.getByTestId('message-ai'))

    expect(await screen.findByTestId('assistant-task')).toBeTruthy()
    expect(screen.getByTestId('message-create-task')).toBeTruthy()
  })

  it('never puts the form of Tasks inside the AI submenu', async () => {
    await openMenu(
      actions({ onAskAssistant: jest.fn(), onCreateTask: jest.fn() })
    )

    fireEvent.click(screen.getByTestId('message-ai'))
    await screen.findByTestId('assistant-task')

    const submenu = screen
      .getByTestId('assistant-task')
      .closest('[role="menu"]')
    expect(submenu).not.toBeNull()
    expect(submenu?.contains(screen.getByTestId('message-create-task'))).toBe(
      false
    )
  })

  it('shows the form of Tasks alone in the main menu, with no AI item', async () => {
    await openMenu(actions({ onCreateTask: jest.fn() }))

    expect(screen.getByTestId('message-create-task')).toBeTruthy()
    expect(screen.queryByTestId('message-ai')).toBeNull()
  })

  it('shows the animated icon of the assistant on « Ask my assistant »', async () => {
    await openMenu(actions({ onAskAssistant: jest.fn() }))
    fireEvent.click(screen.getByTestId('message-ai'))

    const row = await screen.findByTestId('message-ask-assistant')

    expect(within(row).getByTestId('assistant-icon')).toBeTruthy()
  })

  it('runs « Ask my assistant » and closes the menu', async () => {
    const onAskAssistant = jest.fn()
    await openMenu(actions({ onAskAssistant }))
    fireEvent.click(screen.getByTestId('message-ai'))

    fireEvent.click(await screen.findByTestId('message-ask-assistant'))

    expect(onAskAssistant).toHaveBeenCalledTimes(1)
    await waitFor(() => {
      expect(screen.queryByTestId('message-ai')).toBeNull()
    })
  })

  it('runs the meeting row with its task and closes the menu', async () => {
    const onAskAssistant = jest.fn()
    await openMenu(actions({ onAskAssistant }))
    fireEvent.click(screen.getByTestId('message-ai'))

    fireEvent.click(await screen.findByTestId('assistant-meeting'))

    expect(onAskAssistant).toHaveBeenCalledWith('meeting')
    await waitFor(() => {
      expect(screen.queryByTestId('message-ai')).toBeNull()
    })
  })
})

describe('Translate inside the AI item', () => {
  const LANGUAGES = [
    'french',
    'english',
    'russian',
    'vietnamese',
    'german',
    'spanish',
    'italian',
    'mongolian'
  ]

  async function openLanguages(translate: jest.Mock): Promise<void> {
    await openMenu(actions({ translate }))
    fireEvent.click(screen.getByTestId('message-ai'))
    fireEvent.click(await screen.findByTestId('message-translate'))
  }

  it('opens the eight languages on a press', async () => {
    await openLanguages(jest.fn())

    for (const language of LANGUAGES) {
      expect(
        await screen.findByTestId(`message-translate-${language}`)
      ).toBeTruthy()
    }
  })

  it('opens them on arrow right too, the keyboard on the first', async () => {
    await openMenu(actions({ translate: jest.fn() }))
    fireEvent.click(screen.getByTestId('message-ai'))
    const translate = await screen.findByTestId('message-translate')
    translate.focus()

    fireEvent.keyDown(translate, { key: 'ArrowRight' })

    const french = await screen.findByTestId('message-translate-french')
    await waitFor(() => {
      expect(document.activeElement).toBe(french)
    })
  })

  it('translates into the language picked and closes the menu', async () => {
    const translate = jest.fn().mockResolvedValue('x')
    await openLanguages(translate)

    fireEvent.click(await screen.findByTestId('message-translate-french'))

    expect(translate).toHaveBeenCalledWith('translate-french')
    await waitFor(() => {
      expect(screen.queryByTestId('message-ai')).toBeNull()
    })
  })

  it('arrow left closes the languages alone, the AI rows stay', async () => {
    await openLanguages(jest.fn())
    const french = await screen.findByTestId('message-translate-french')

    fireEvent.keyDown(french, { key: 'ArrowLeft' })

    await waitFor(() => {
      expect(screen.queryByTestId('message-translate-french')).toBeNull()
    })
    expect(screen.getByTestId('message-translate')).toBeTruthy()
    expect(screen.getByTestId('message-ai')).toBeTruthy()
  })

  it('Escape closes the languages alone, the menu stays', async () => {
    await openLanguages(jest.fn())
    const french = await screen.findByTestId('message-translate-french')

    fireEvent.keyDown(french, { key: 'Escape' })

    await waitFor(() => {
      expect(screen.queryByTestId('message-translate-french')).toBeNull()
    })
    expect(screen.getByTestId('message-ai')).toBeTruthy()
  })
})

// The icons are drawn in the primary blue of the theme: the item, and each row
describe('the icons of the AI item', () => {
  /** The first element from the icon up, inside `row`, drawn in `colour`. */
  const isDrawnIn = (row: HTMLElement, colour: string): boolean => {
    let node: Element | null = row.querySelector('svg')
    while (node && row.contains(node)) {
      if (getComputedStyle(node).color === colour) return true
      node = node.parentElement
    }
    return false
  }

  it('has its icon in the primary colour of the theme', async () => {
    await openMenu(actions({ translate: jest.fn(), onCopy: jest.fn() }))

    const primary = themePrimary()
    const ai = screen.getByTestId('message-ai')
    expect(ai.querySelector('svg')).not.toBeNull()
    expect(isDrawnIn(ai, primary)).toBe(true)
    // Not the text colour of the other items
    const copy = screen.getByTestId('message-copy')
    expect(isDrawnIn(copy, primary)).toBe(false)
  })

  it('has every row of its submenu with an icon in the primary colour', async () => {
    await openMenu(actions({ translate: jest.fn(), onAskAssistant: jest.fn() }))
    fireEvent.click(screen.getByTestId('message-ai'))
    const primary = themePrimary()

    for (const id of [
      'message-translate',
      'message-ask-assistant',
      'assistant-email',
      'assistant-task',
      'assistant-meeting'
    ]) {
      const row = await screen.findByTestId(id)
      expect(row.querySelector('svg')).not.toBeNull()
      expect(isDrawnIn(row, primary)).toBe(true)
    }
  })
})
