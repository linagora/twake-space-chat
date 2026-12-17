import { useState, type RefObject } from 'react'

import { computeAttachmentKind, inferMimeType } from '@/domain/attachment'
import { randomId } from '@/domain/randomId'

import { useChatApp } from './chatAppContext'
import { draftKey } from './drafts'
import { readMediaInfo } from './mediaInfo'
import { release, type StagedFile } from './outgoingFiles'
import { readStaged, writeStaged } from './stagedFilesStore'

function hasPreview(file: File): boolean {
  return (
    file.type.startsWith('image/') ||
    computeAttachmentKind(inferMimeType(file.name, file.type)) === 'video'
  )
}

function viewingOf(
  staged: readonly StagedFile[],
  id: string | null
): (StagedFile & { previewUrl: string }) | null {
  const open = staged.find(item => item.id === id)
  return open?.previewUrl ? { ...open, previewUrl: open.previewUrl } : null
}

export function useStagedFiles(
  roomId: string,
  threadId: string | null,
  report: (problem: string | null) => void,
  composerFocus?: RefObject<(() => void) | null>
): {
  staged: readonly StagedFile[]
  viewing: (StagedFile & { previewUrl: string }) | null
  setViewingId: (id: string | null) => void
  add: (files: readonly File[]) => void
  remove: (id: string) => void
  empty: () => void
} {
  const { app, accountKey } = useChatApp()
  const key = `${accountKey}|${draftKey(roomId, threadId)}`
  const [staged, setStagedState] = useState<readonly StagedFile[]>(() =>
    readStaged(key)
  )
  const setStaged = (next: readonly StagedFile[]): void => {
    setStagedState(next)
    writeStaged(key, next)
  }
  const [viewingId, setViewingId] = useState<string | null>(null)

  const add = (files: readonly File[]): void => {
    if (files.length === 0) return
    report(null)
    const added = files.map(file => ({
      id: randomId(),
      file,
      previewUrl: hasPreview(file) ? URL.createObjectURL(file) : null,
      info: readMediaInfo(file)
    }))
    setStaged([...readStaged(key), ...added])
  }

  const remove = (id: string): void => {
    const item = staged.find(other => other.id === id)
    if (!item) return
    release(item)
    setStaged(staged.filter(other => other.id !== id))
    if (viewingId === id) setViewingId(null)
    app.tracking.trackUiAction({
      name: 'attachment_discarded',
      roomId,
      input: 'pointer'
    })
    composerFocus?.current?.()
  }

  const empty = (): void => {
    setStaged([])
    setViewingId(null)
  }

  return {
    staged,
    viewing: viewingOf(staged, viewingId),
    setViewingId,
    add,
    remove,
    empty
  }
}
