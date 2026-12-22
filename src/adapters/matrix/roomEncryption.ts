import type { MatrixClient } from 'matrix-js-sdk'

import { ignoreExpected } from '@/domain/expected'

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
