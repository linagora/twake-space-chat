import { type MatrixClient, type MatrixEvent } from 'matrix-js-sdk'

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
