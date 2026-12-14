/** @jest-environment jsdom */
import { type IntentDocument } from 'cozy-interapp'

import { WorkplaceStack } from '@/adapters/drive/WorkplaceStack'
import { sso, stackAnswer, TOKEN_EXCHANGE } from '@/adapters/drive/testing'
import { type AssistantContext } from '@/application/ports/AssistantPanel'

import {
  READY_TIMEOUT_MS,
  TwakeAssistantPanel,
  insertedText,
  intentDataOf
} from './TwakeAssistantPanel'

const INTENT: IntentDocument = {
  id: 'intent-1',
  attributes: { action: 'OPEN', type: 'io.cozy.ai.chat.conversations' }
}

const CONTEXT: AssistantContext = {
  content: '2026-12-14 09:05 Alice: Lunch at noon?',
  suggestions: [
    {
      name: 'all',
      message: 'Résumer la conversation',
      instructions: 'Summarise the conversation.'
    }
  ],
  insertLabel: 'Insérer',
  theme: 'dark'
}

describe('what the user hands back', () => {
  it('is the text of the answer under which « Insert » was pressed', () => {
    expect(
      insertedText({
        answerAction: 'insert',
        text: 'A summary',
        format: 'markdown'
      })
    ).toBe('A summary')
  })

  it('is nothing for any other result of the assistant', () => {
    expect(insertedText(null)).toBeNull()
    expect(insertedText('insert')).toBeNull()
    expect(insertedText({ answerAction: 'replace', text: 'x' })).toBeNull()
    expect(insertedText({ answerAction: 'insert' })).toBeNull()
    expect(insertedText({ answerAction: 'insert', text: 3 })).toBeNull()
    expect(insertedText({ tool: 'insert_slide', params: {} })).toBeNull()
    expect(insertedText({ request: 'panel', draft: 'Shorter' })).toBeNull()
  })
})

// twake-assistant docs/assistant-intent.md
describe('what the assistant is given', () => {
  it('is the text, the answer button, the theme and the chips of the app', () => {
    const data = intentDataOf(CONTEXT)

    expect(data.content).toBe(CONTEXT.content)
    expect(data.theme).toEqual({ type: 'dark' })
    expect(data.answerActions).toEqual([{ name: 'insert', label: 'Insérer' }])
    expect(data.suggestions).toEqual([
      expect.objectContaining({
        name: 'all',
        message: 'Résumer la conversation',
        instructions: 'Summarise the conversation.'
      })
    ])
  })

  // Without a label the assistant draws the chip with its name (« all »)
  it('labels each chip in the language of the user', () => {
    const { suggestions } = intentDataOf(CONTEXT) as {
      suggestions: { label?: string }[]
    }

    expect(suggestions.map(chip => chip.label)).toEqual([
      'Résumer la conversation'
    ])
  })

  it('has no answer button where the user may not write', () => {
    expect(
      intentDataOf({ ...CONTEXT, insertLabel: null }).answerActions
    ).toEqual([])
  })

  it('answers from the messages alone, not from the documents of the user', () => {
    expect(intentDataOf(CONTEXT).documents).toBe(false)
  })
})

interface Started {
  onResult?: (result: unknown) => void
  onReadyToUse?: () => void
  onHideCross?: () => void
}

describe('TwakeAssistantPanel', () => {
  const realFetch = global.fetch
  const stack = (): WorkplaceStack =>
    new WorkplaceStack('https://{workplaceFqdn}', sso, 'alice')

  let calls: string[]
  beforeEach(() => {
    calls = []
    global.fetch = jest.fn((input: string | URL) => {
      calls.push(input.toString())
      return stackAnswer(TOKEN_EXCHANGE)
    }) as never
  })
  afterEach(() => {
    global.fetch = realFetch
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  /** The stack answers the intent; `started` is what the frame is given. */
  async function spyOnIntent(
    behaviour: 'stays open' | 'closes' = 'stays open'
  ): Promise<{
    create: jest.SpyInstance
    stop: jest.Mock
    started: () => Started | null
  }> {
    const intents = await import('cozy-interapp')
    const stop = jest.fn()
    let options: Started | null = null
    const create = jest
      .spyOn(intents.default.prototype, 'create')
      .mockImplementation(() =>
        Object.assign(Promise.resolve(INTENT), {
          start: (_element: HTMLElement, given?: unknown) => {
            options = given as Started
            return Object.assign(
              behaviour === 'closes'
                ? Promise.resolve(null)
                : new Promise<never>(() => undefined),
              { stop, sendData: () => undefined }
            )
          }
        })
      )
    return { create, stop, started: () => options }
  }

  it('creates OPEN io.cozy.ai.chat.conversations on the stack of the workplace, with the data', async () => {
    const { create } = await spyOnIntent('closes')
    const opening = new TwakeAssistantPanel(stack()).open(
      document.createElement('div'),
      CONTEXT,
      { onReady: jest.fn(), onInsert: jest.fn() },
      new AbortController().signal
    )

    await expect(opening).resolves.toBeUndefined()
    expect(calls[0]).toBe('https://alice.twake.app/auth/token_exchange')
    expect(create).toHaveBeenCalledWith(
      'OPEN',
      'io.cozy.ai.chat.conversations',
      intentDataOf(CONTEXT)
    )
  })

  it('says it is ready when the assistant shows, and hands over what is inserted, as often as the user does', async () => {
    const { started } = await spyOnIntent()
    const events = { onReady: jest.fn(), onInsert: jest.fn() }
    const closing = new AbortController()
    const opening = new TwakeAssistantPanel(stack()).open(
      document.createElement('div'),
      CONTEXT,
      events,
      closing.signal
    )
    for (let turn = 0; turn < 30 && started() === null; turn += 1) {
      await new Promise(resolve => setTimeout(resolve, 0))
    }

    started()?.onReadyToUse?.()
    started()?.onResult?.({
      answerAction: 'insert',
      text: 'First',
      format: 'markdown'
    })
    started()?.onResult?.({
      answerAction: 'insert',
      text: 'Second',
      format: 'markdown'
    })
    started()?.onResult?.({ tool: 'insert_slide', params: {} })

    expect(events.onReady).toHaveBeenCalledTimes(1)
    expect(events.onInsert.mock.calls).toEqual([['First'], ['Second']])
    closing.abort()
    await expect(opening).resolves.toBeUndefined()
  })

  it('leaves the close button to the assistant', async () => {
    const { started } = await spyOnIntent()
    const closing = new AbortController()
    const opening = new TwakeAssistantPanel(stack()).open(
      document.createElement('div'),
      CONTEXT,
      { onReady: jest.fn(), onInsert: jest.fn() },
      closing.signal
    )
    for (let turn = 0; turn < 30 && started() === null; turn += 1) {
      await new Promise(resolve => setTimeout(resolve, 0))
    }

    expect(started()?.onHideCross).toEqual(expect.any(Function))
    closing.abort()
    await opening
  })

  it('removes the frame and resolves, without a failure, when closed', async () => {
    const { started, stop } = await spyOnIntent()
    const events = { onReady: jest.fn(), onInsert: jest.fn() }
    const closing = new AbortController()
    const opening = new TwakeAssistantPanel(stack()).open(
      document.createElement('div'),
      CONTEXT,
      events,
      closing.signal
    )
    for (let turn = 0; turn < 30 && started() === null; turn += 1) {
      await new Promise(resolve => setTimeout(resolve, 0))
    }

    closing.abort()

    await expect(opening).resolves.toBeUndefined()
    expect(stop).toHaveBeenCalled()
    // An answer that comes after the closing is not inserted
    started()?.onResult?.({
      answerAction: 'insert',
      text: 'Late',
      format: 'markdown'
    })
    expect(events.onInsert).not.toHaveBeenCalled()
  })

  it('shows no frame when closed during the sign-in to the stack', async () => {
    const intents = await import('cozy-interapp')
    const create = jest.spyOn(intents.default.prototype, 'create')
    let answer: () => void = () => undefined
    global.fetch = jest.fn(
      () =>
        new Promise(resolve => {
          answer = () => {
            resolve(stackAnswer(TOKEN_EXCHANGE))
          }
        })
    ) as never
    const closing = new AbortController()
    const opening = new TwakeAssistantPanel(stack()).open(
      document.createElement('div'),
      CONTEXT,
      { onReady: jest.fn(), onInsert: jest.fn() },
      closing.signal
    )
    await new Promise(resolve => setTimeout(resolve, 0))

    closing.abort()
    answer()

    await expect(opening).resolves.toBeUndefined()
    expect(create).not.toHaveBeenCalled()
  })

  it('signs in before showing when the user has no session on the stack yet', async () => {
    let idToken: string | null = null
    const silently = jest.fn(() => {
      idToken = 'id'
      return Promise.resolve()
    })
    const { create } = await spyOnIntent('closes')
    const panel = new TwakeAssistantPanel(
      new WorkplaceStack(
        'https://{workplaceFqdn}',
        { ...sso, getIdToken: () => idToken, startLoginSilently: silently },
        'alice'
      )
    )

    await panel.open(
      document.createElement('div'),
      CONTEXT,
      { onReady: jest.fn(), onInsert: jest.fn() },
      new AbortController().signal
    )

    expect(silently).toHaveBeenCalledTimes(1)
    expect(create).toHaveBeenCalled()
  })

  it('fails and removes the frame when the assistant never shows', async () => {
    jest.useFakeTimers()
    const { stop } = await spyOnIntent()
    const opening = new TwakeAssistantPanel(stack()).open(
      document.createElement('div'),
      CONTEXT,
      { onReady: jest.fn(), onInsert: jest.fn() },
      new AbortController().signal
    )
    const failure = opening.then(
      () => null,
      (error: unknown) => error
    )

    await jest.advanceTimersByTimeAsync(READY_TIMEOUT_MS)

    expect(await failure).toEqual(new Error('not_ready'))
    expect(stop).toHaveBeenCalled()
  })

  it('resolves when the user closes the assistant from its own header', async () => {
    await spyOnIntent('closes')

    await expect(
      new TwakeAssistantPanel(stack()).open(
        document.createElement('div'),
        CONTEXT,
        { onReady: jest.fn(), onInsert: jest.fn() },
        new AbortController().signal
      )
    ).resolves.toBeUndefined()
  })
})
