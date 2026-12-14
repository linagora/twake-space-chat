/** @jest-environment jsdom */
import { WorkplaceStack } from '@/adapters/drive/WorkplaceStack'
import { sso, stackAnswer, TOKEN_EXCHANGE } from '@/adapters/drive/testing'
import { describeAssistantPanelContract } from '@/application/ports/contracts/AssistantPanel.contract'

import { TwakeAssistantPanel } from './TwakeAssistantPanel'

interface Started {
  container: HTMLElement
  onReadyToUse: () => void
  onResult: (result: unknown) => void
  settle: () => void
  fail: (error: unknown) => void
}

describe('TwakeAssistantPanel', () => {
  const realFetch = global.fetch
  let started: Started[]

  beforeEach(() => {
    started = []
    global.fetch = jest.fn(() => stackAnswer(TOKEN_EXCHANGE)) as never
  })
  afterEach(() => {
    global.fetch = realFetch
    jest.restoreAllMocks()
  })

  /** The intent of the stack, faked: the frame is made once started. */
  async function fakeIntents(): Promise<void> {
    const intents = await import('cozy-interapp')
    jest.spyOn(intents.default.prototype, 'create').mockImplementation((() =>
      Object.assign(
        Promise.resolve({
          id: 'intent-1',
          attributes: { action: 'OPEN', type: 'io.cozy.ai.chat.conversations' }
        }),
        {
          start: (container: HTMLElement, callbacks: Started) => {
            let settle: () => void = () => undefined
            let fail: (error: unknown) => void = () => undefined
            const run = Object.assign(
              new Promise<unknown>((resolve, reject) => {
                settle = () => {
                  resolve(null)
                }
                fail = reject
              }),
              { stop: jest.fn(), sendData: () => undefined }
            )
            started.push({ ...callbacks, container, settle, fail })
            return run
          }
        }
      )) as never)
  }

  /** The assistant shown last, once the sign-in and the intent are done. */
  async function last(): Promise<Started> {
    for (let turn = 0; turn < 30 && started.length === 0; turn += 1) {
      await new Promise(resolve => setTimeout(resolve, 0))
    }
    const shown = started.at(-1)
    if (!shown) throw new Error('the assistant was never shown')
    return shown
  }

  describeAssistantPanelContract(async () => {
    await fakeIntents()
    return {
      port: new TwakeAssistantPanel(
        new WorkplaceStack('https://{workplaceFqdn}', sso, 'alice')
      ),
      makeContainer: () => document.createElement('div'),
      ready: async () => {
        ;(await last()).onReadyToUse()
      },
      insert: async text => {
        ;(await last()).onResult({
          answerAction: 'insert',
          text,
          format: 'markdown'
        })
      },
      closeByUser: async () => {
        ;(await last()).settle()
      },
      fail: async () => {
        ;(await last()).fail(new Error('not_ready'))
      },
      drawnIn: async () => (await last()).container
    }
  })
})
