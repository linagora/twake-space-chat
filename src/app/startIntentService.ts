import Intents, { type IntentServiceAPI } from 'cozy-interapp'

import { type IntentFetch } from '@/application/ports/IntentFetch'
import { parseInvitationTarget } from '@/domain/contact'
import { expected } from '@/domain/expected'
import { isRecord } from '@/domain/json'
import { parseMailShare } from '@/domain/mailShare'
import { parseMatrixUserId } from '@/domain/roomManagement'

const CLIENT_ANSWER_TIMEOUT_MS = 30_000

type IntentKind = 'mailShare' | 'directChat'
interface IntentFrame {
  kind: IntentKind
  service: IntentServiceAPI
}

function intentKind(attributes: unknown): IntentKind | null {
  if (!isRecord(attributes) || typeof attributes.action !== 'string')
    return null
  const action = attributes.action.toUpperCase()
  if (action === 'SHARE' && attributes.type === 'io.cozy.mails')
    return 'mailShare'
  if (action === 'OPEN' && attributes.type === 'io.cozy.chat.conversations')
    return 'directChat'
  return null
}

async function startFrame(request: IntentFetch): Promise<IntentFrame> {
  const intentId = new URLSearchParams(window.location.search).get('intent')
  if (window.parent === window || !intentId || !/^[\w-]+$/.test(intentId))
    throw new Error('Expected a framed Chat intent')

  const path = `/intents/${intentId}`
  const document = await request('GET', path)
  const kind =
    isRecord(document) && isRecord(document.data)
      ? intentKind(document.data.attributes)
      : null
  if (!kind) throw new Error('Unsupported Chat intent')

  // Use the response already read for the handshake's own GET. The action
  // that selected the frame check and the action served must agree.
  const intents = new Intents({
    fetch: (method, nextPath, body) =>
      method === 'GET' && nextPath === path
        ? Promise.resolve(document)
        : request(method, nextPath, body)
  })
  const service = await intents.createService(intentId, window, {
    requireFrameAncestors: kind === 'directChat'
  })
  if (intentKind(service.getIntent().attributes) !== kind) {
    service.cancel()
    throw new Error('Chat intent changed during the handshake')
  }
  return { kind, service }
}

async function waitForFrame(
  pending: Promise<IntentFrame>
): Promise<IntentFrame> {
  let timer = 0
  const timeout = new Promise<null>(resolve => {
    timer = window.setTimeout(() => {
      resolve(null)
    }, CLIENT_ANSWER_TIMEOUT_MS)
  })
  try {
    const service = await Promise.race([pending, timeout])
    if (service) return service
    void pending
      .then(
        late => {
          late.service.throw(new Error('Chat stopped waiting for the intent'))
          return null
        },
        () => undefined
      )
      .catch(expected('Late clients may have already ended the intent'))
    throw new Error('Chat intent did not answer')
  } finally {
    window.clearTimeout(timer)
  }
}

type ChatIntent =
  | {
      kind: 'mailShare'
      service: IntentServiceAPI
      share: ReturnType<typeof parseMailShare>
    }
  | {
      kind: 'directChat'
      service: IntentServiceAPI
      userId: string | null
      hasDock: boolean
    }

async function resolveChatTarget(
  data: unknown,
  findUserByEmail: (email: string) => Promise<string | null>
): Promise<string | null> {
  if (typeof data !== 'object' || data === null) return null
  if ('userId' in data) {
    return typeof data.userId === 'string' && !('email' in data)
      ? parseMatrixUserId(data.userId)
      : null
  }
  if (!('email' in data) || typeof data.email !== 'string') return null

  const email = parseInvitationTarget(data.email)
  if (email?.medium !== 'email') return null
  return findUserByEmail(email.contact)
}

export async function startIntentService(
  request: IntentFetch,
  findUserByEmail: (email: string) => Promise<string | null>
): Promise<ChatIntent> {
  const { kind, service } = await waitForFrame(startFrame(request))
  const data = service.getData()
  if (kind === 'mailShare') {
    return { kind, service, share: parseMailShare(data) }
  }
  const userId = await resolveChatTarget(data, findUserByEmail)
  const hasDock = isRecord(data) && data.chatDock === true
  return { kind, service, userId, hasDock }
}
