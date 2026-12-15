import { type MatrixClient, type MatrixEvent } from 'matrix-js-sdk'
import { EventShieldReason } from 'matrix-js-sdk/lib/crypto-api'

import { ignoreExpected } from '@/domain/expected'
import { type Message } from '@/domain/message'

import { isRoomEncrypted } from './roomEncryption'

const UNVOUCHED_DEVICE: readonly (EventShieldReason | null)[] = [
  EventShieldReason.UNSIGNED_DEVICE,
  EventShieldReason.UNKNOWN_DEVICE,
  EventShieldReason.MISMATCHED_SENDER
]

async function shieldOf(
  client: MatrixClient,
  event: MatrixEvent
): Promise<Message['shield']> {
  if (!event.isEncrypted()) return 'not_encrypted'
  try {
    const info = await client.getCrypto()?.getEncryptionInfoForEvent(event)
    return UNVOUCHED_DEVICE.includes(info?.shieldReason ?? null)
      ? 'unverified_device'
      : undefined
  } catch (error) {
    ignoreExpected(
      error,
      'a crypto that cannot tell gives no mark, the message is still listed'
    )
    // The crypto cannot tell: no mark, the message is still listed
    return undefined
  }
}

/**
 * Marks the messages the encryption did not vouch for, in an encrypted room
 * only. A message on its way, a deleted one, a call line and a row built
 * from a state event are left alone.
 */
export async function withShields(
  client: MatrixClient,
  roomId: string,
  messages: readonly Message[],
  events: readonly MatrixEvent[]
): Promise<readonly Message[]> {
  if (!(await isRoomEncrypted(client, roomId))) return messages
  const byId = new Map(events.map(event => [event.getId(), event]))
  return Promise.all(
    messages.map(async message => {
      const event = byId.get(message.id)
      if (
        !event ||
        message.call ||
        message.notice === 'deleted' ||
        message.sendStatus !== 'sent' ||
        event.isState() ||
        event.isRedacted()
      ) {
        return message
      }
      const shield = await shieldOf(client, event)
      return shield ? { ...message, shield } : message
    })
  )
}
