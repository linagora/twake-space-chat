import { type MatrixClient, type MatrixEvent } from 'matrix-js-sdk'

/**
 * With sliding sync the SDK decrypts only the last event of a room and
 * those past the read receipt: what the screen shows is asked for here,
 * and `Decrypted` notifies the screen when a message can be read.
 */
export function decryptShown(
  client: MatrixClient,
  events: readonly MatrixEvent[]
): void {
  for (const event of events) {
    if (event.shouldAttemptDecryption()) {
      void client.decryptEventIfNeeded(event)
    }
  }
}
