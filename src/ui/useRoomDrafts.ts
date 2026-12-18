import { useState } from 'react'

import { draftKey, readDraft, useDraftsVersion } from './drafts'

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
