import { useState } from 'react'

import { draftKey, readDraft, useDraftsVersion } from './drafts'

/**
 * The draft of each room of the list, read from the storage of the tab at
 * most once per room. Used by RoomList, which shows « Draft » under a row.
 *
 * How: subscribes to the drafts with useDraftsVersion; the reader it returns
 * keeps what it read, and a new reader starts when a draft appears or goes,
 * when another tab changes the text of one, or when the open room changes (the text left in a room is final once it is
 * left; the open room shows its draft in the composer, never in its row).
 * Before, every row read the storage at every render of the list, a chip
 * press included (#1359).
 */
export function useRoomDrafts(
  openRoomId: string | null
): (roomId: string) => string {
  const version = useDraftsVersion()
  const made = (): Reader => ({
    version,
    openRoomId,
    draftOf: keptReader(openRoomId)
  })
  const [reader, setReader] = useState(made)
  // A new reader when what it read may differ: state adjusted during the
  // render, as React does for a changed prop, no Effect
  if (reader.version === version && reader.openRoomId === openRoomId)
    return reader.draftOf
  const next = made()
  setReader(next)
  return next.draftOf
}

interface Reader {
  version: number
  openRoomId: string | null
  draftOf: (roomId: string) => string
}

function keptReader(openRoomId: string | null): (roomId: string) => string {
  const kept = new Map<string, string>()
  return roomId => {
    if (roomId === openRoomId) return ''
    let text = kept.get(roomId)
    if (text === undefined) {
      text = readDraft(draftKey(roomId))
      kept.set(roomId, text)
    }
    return text
  }
}
