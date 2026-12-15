import {
  RelationType,
  type MatrixClient,
  type MatrixEvent
} from 'matrix-js-sdk'

import { ignoreExpected } from '@/domain/expected'
import { type MessageVersion } from '@/domain/message'

import { readVersionText } from './readMessages'

/** The first text of a message then each correction, oldest first. */
export async function readMessageVersions(
  client: MatrixClient,
  roomId: string,
  messageId: string
): Promise<readonly MessageVersion[]> {
  const event = client.getRoom(roomId)?.findEventById(messageId)
  if (!event) return []
  const original: MessageVersion = {
    text: readVersionText(event.getOriginalContent()),
    sentAt: event.getTs()
  }
  let edits: readonly MatrixEvent[]
  try {
    edits = (
      await client.relations(roomId, messageId, RelationType.Replace, null)
    ).events
  } catch (error) {
    ignoreExpected(error, 'the edit the client holds stands in')
    const replacing = event.replacingEvent()
    edits = replacing ? [replacing] : []
  }
  // Only the author can correct a message (spec): others are ignored
  return [
    original,
    ...edits
      .filter(edit => edit.getSender() === event.getSender())
      .toSorted((a, b) => a.getTs() - b.getTs())
      .map(edit => ({
        text: readVersionText(edit.getContent()['m.new_content']),
        sentAt: edit.getTs()
      }))
  ]
}
