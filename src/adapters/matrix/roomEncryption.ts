import type { MatrixClient } from 'matrix-js-sdk'

import { ignoreExpected } from '@/domain/expected'

/**
 * Whether a room is encrypted: its state says so, or the crypto of the device
 * remembers it (kept in its store, so a server that drops `m.room.encryption`
 * later cannot turn it off). A crypto that fails is taken as encrypted.
 */
export async function isRoomEncrypted(
  client: MatrixClient,
  roomId: string
): Promise<boolean> {
  if (client.getRoom(roomId)?.hasEncryptionStateEvent()) return true
  try {
    const crypto = client.getCrypto()
    return (await crypto?.isEncryptionEnabledInRoom(roomId)) === true
  } catch (error) {
    ignoreExpected(
      error,
      'a crypto that cannot tell fails closed, the room is taken as encrypted'
    )
    return true
  }
}
