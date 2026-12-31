/** @jest-environment jsdom */
import { act, fireEvent, render, screen } from '@testing-library/react'

import { sendHeld } from '@/app/heldActions'
import { type Result } from '@/domain/result'
import { themed } from '@/test/renderWithTheme'

import { ToastHost } from './toasts'
import { showUndo, undoable, undoableAll, UNDO_MS } from './undoable'

let mockIsTeamsTab = true
let mockFinish: (() => Promise<void>) | null = null
jest.mock('@/app/teamsTab', () => ({
  isTeamsTab: () => mockIsTeamsTab,
  finishBeforeTeamsCloses: (finish: () => Promise<void>) => {
    mockFinish = finish
    return Promise.resolve()
  }
}))

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const t = (key: string): string => key
const REFUSED: Result<string> = { ok: false, error: 'M_FORBIDDEN' }

interface Sent {
  sent: string[]
  byPage: string[]
  send: (
    what: string,
    result?: Result<string>
  ) => (isPageClosing: boolean) => Promise<Result<string>>
}

function makeSent(): Sent {
  const sent: string[] = []
  const byPage: string[] = []
  return {
    sent,
    byPage,
    send:
      (what, result = { ok: true }) =>
      isPageClosing => {
        sent.push(what)
        if (isPageClosing) byPage.push(what)
        return Promise.resolve(result)
      }
  }
}

function setVisibility(state: DocumentVisibilityState): void {
  Object.defineProperty(document, 'visibilityState', {
    value: state,
    configurable: true
  })
  document.dispatchEvent(new Event('visibilitychange'))
}

async function pass(ms: number): Promise<void> {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms)
  })
}

async function hold({ send }: Sent, what: string): Promise<Result<string>> {
  let result: Result<string> = REFUSED
  await act(async () => {
    result = await undoable(t, `${what} will go`, send(what))
  })
  return result
}

describe('an action the homeserver cannot give back', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    mockIsTeamsTab = true
    render(themed(<ToastHost />))
  })

  afterEach(async () => {
    await act(() => sendHeld())
    setVisibility('visible')
    jest.useRealTimers()
  })

  it('is sent at once outside Teams', async () => {
    mockIsTeamsTab = false
    const { sent, send } = makeSent()

    expect(await undoable(t, '', send('message', REFUSED))).toBe(REFUSED)
    expect(await undoableAll(t, '', [send('a'), send('b', REFUSED)])).toEqual([
      { ok: true },
      REFUSED
    ])
    expect(sent).toEqual(['message', 'a', 'b'])
    expect(screen.queryByTestId('undo-notice')).toBe(null)
  })

  it('waits in a tab of Teams, which says it, then is sent', async () => {
    const actions = makeSent()

    expect(await hold(actions, 'message')).toEqual({ ok: true })
    await pass(UNDO_MS - 1)
    expect(actions.sent).toEqual([])
    expect(screen.getByText('message will go')).toBeTruthy()

    await pass(1)
    expect(actions.sent).toEqual(['message'])
    expect(actions.byPage).toEqual([])
    expect(screen.queryByText('message will go')).toBe(null)
  })

  it('is never sent once undone', async () => {
    const actions = makeSent()
    await hold(actions, 'message')

    fireEvent.click(screen.getByTestId('undo'))
    await pass(UNDO_MS * 2)

    expect(actions.sent).toEqual([])
    expect(screen.queryByTestId('undo-notice')).toBe(null)
  })

  it('goes when another one starts, which has its own notice', async () => {
    const actions = makeSent()
    await hold(actions, 'first')
    await hold(actions, 'second')

    expect(actions.sent).toEqual(['first'])
    expect(screen.getByText('second will go')).toBeTruthy()
    fireEvent.click(screen.getByTestId('undo'))
    await pass(UNDO_MS)
    expect(actions.sent).toEqual(['first'])
  })

  it('goes when a folder is deleted, whose notice keeps its own time', async () => {
    const actions = makeSent()
    await hold(actions, 'message')
    await pass(UNDO_MS - 1)

    await act(async () => {
      showUndo(t, 'folder deleted', jest.fn())
      await Promise.resolve()
    })
    expect(actions.sent).toEqual(['message'])
    await pass(UNDO_MS - 1)
    expect(screen.getByText('folder deleted')).toBeTruthy()
  })

  it.each([
    ['goes away', () => window.dispatchEvent(new Event('pagehide'))],
    [
      'is hidden',
      () => {
        setVisibility('hidden')
      }
    ]
  ])('is asked by the page itself when it %s', async (_when, leave) => {
    const actions = makeSent()
    await hold(actions, 'message')
    setVisibility('visible')
    expect(actions.sent).toEqual([])

    await act(async () => {
      leave()
      await Promise.resolve()
    })
    expect(actions.byPage).toEqual(['message'])
    expect(actions.sent).toEqual(['message'])
  })

  it('goes through the worker when Teams waits for the tab it closes', async () => {
    const actions = makeSent()
    await hold(actions, 'message')

    await act(async () => {
      await mockFinish?.()
    })
    expect(actions.sent).toEqual(['message'])
    expect(actions.byPage).toEqual([])
  })

  it('says when the homeserver refuses it', async () => {
    const { send } = makeSent()
    await act(async () => {
      await undoableAll(t, '', [send('a'), send('b', REFUSED)])
    })

    await pass(UNDO_MS)
    expect(screen.getByText('chat.actionFailed')).toBeTruthy()
  })
})
