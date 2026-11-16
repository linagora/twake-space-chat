/** @jest-environment jsdom */
import { WorkplaceStack } from '@/adapters/drive/WorkplaceStack'
import { sso, stackAnswer, TOKEN_EXCHANGE } from '@/adapters/drive/testing'
import {
  type CallFrameOptions,
  type CallFrameHandlers
} from '@/application/ports/CallFrame'
import { MEET_TOKEN } from '@/application/ports/contracts/CallFrame.contract'

import { CozyIntentCallFrame } from './CozyIntentCallFrame'

const options: CallFrameOptions = {
  roomId: '!room:example.org',
  server: { url: 'wss://livekit.example.org', token: MEET_TOKEN },
  meetUrl: 'https://meet.example.org/api',
  withCamera: true,
  withMicrophone: true
}

const realFetch = global.fetch

/** What cozy-interapp 0.24.2 makes, once the stack answered the intent. */
function serviceIframe(): HTMLIFrameElement {
  const iframe = document.createElement('iframe')
  iframe.setAttribute('src', 'https://meet.example.org/')
  iframe.setAttribute('allow', 'clipboard-write')
  return iframe
}

async function flush(): Promise<void> {
  for (let tries = 0; tries < 10; tries += 1) {
    await new Promise(resolve => {
      setTimeout(resolve, 0)
    })
  }
}

/** The fake `start` adds a real iframe to the container after an await. */
async function fakeIntents(): Promise<void> {
  const intents = await import('cozy-interapp')
  jest.spyOn(intents.default.prototype, 'create').mockImplementation((() =>
    Object.assign(Promise.resolve(), {
      start: (container: HTMLElement) => {
        setTimeout(() => {
          container.appendChild(serviceIframe())
        }, 0)
        return Object.assign(new Promise<unknown>(() => undefined), {
          stop: jest.fn(),
          sendData: jest.fn()
        })
      }
    })) as never)
}

function handlers(): CallFrameHandlers {
  return { onJoined: jest.fn(), onLeft: jest.fn(), onError: jest.fn() }
}

async function opened(): Promise<{
  frame: CozyIntentCallFrame
  container: HTMLElement
  close: () => void
}> {
  const frame = new CozyIntentCallFrame(
    new WorkplaceStack('https://{workplaceFqdn}', sso, 'alice')
  )
  const container = document.createElement('div')
  frame.attach(container)
  const result = await frame.open(options, handlers())
  if (!result.ok) throw new Error('the call did not open')
  return { frame, container, close: result.close }
}

beforeEach(async () => {
  global.fetch = jest.fn(() => stackAnswer(TOKEN_EXCHANGE)) as never
  await fakeIntents()
})

afterEach(() => {
  global.fetch = realFetch
  jest.restoreAllMocks()
})

describe('CozyIntentCallFrame, the frame of the service', () => {
  it('lets the service use the microphone, the camera, the screen, the sound and full screen (its Full screen menu stays in the frame), and keeps the clipboard', async () => {
    const { container } = await opened()
    await flush()

    const allow = container.querySelector('iframe')?.getAttribute('allow') ?? ''
    for (const feature of [
      'clipboard-write',
      'microphone',
      'camera',
      'autoplay',
      'display-capture',
      'fullscreen'
    ]) {
      expect(allow.split(';').map(part => part.trim())).toContain(feature)
    }
  })

  it('fills its container, without a border', async () => {
    const { container } = await opened()
    await flush()

    const iframe = container.querySelector('iframe')
    expect(iframe?.style.width).toBe('100%')
    expect(iframe?.style.height).toBe('100%')
    expect(iframe?.style.borderTopWidth).toMatch(/^0(px)?$/)
  })

  it('does the same for a frame added long after the open', async () => {
    const { container } = await opened()
    await flush()
    container.replaceChildren()

    container.appendChild(serviceIframe())
    await flush()

    const iframe = container.querySelector('iframe')
    expect(iframe?.getAttribute('allow')).toContain('microphone')
    expect(iframe?.style.height).toBe('100%')
  })

  it('leaves a frame added after the call was closed as it is', async () => {
    const { container, close } = await opened()
    await flush()
    close()
    container.replaceChildren()

    container.appendChild(serviceIframe())
    await flush()

    expect(container.querySelector('iframe')?.getAttribute('allow')).toBe(
      'clipboard-write'
    )
  })

  it('leaves a frame added after the element was lost as it is', async () => {
    const { frame, container } = await opened()
    await flush()
    frame.attach(null)
    container.replaceChildren()

    container.appendChild(serviceIframe())
    await flush()

    expect(container.querySelector('iframe')?.getAttribute('allow')).toBe(
      'clipboard-write'
    )
  })
})
