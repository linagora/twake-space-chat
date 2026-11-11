import { useState, type RefObject } from 'react'

import { computeAttachmentKind, inferMimeType } from '@/domain/attachment'

import { useChatApp } from './chatAppContext'
import { readMediaInfo } from './mediaInfo'
import { release, type StagedFile } from './outgoingFiles'

/** Only a picture or a video has a preview to show. */
function hasPreview(file: File): boolean {
  return (
    file.type.startsWith('image/') ||
    computeAttachmentKind(inferMimeType(file.name, file.type)) === 'video'
  )
}

/** The waiting file open in the viewer, when it has a preview to show. */
function viewingOf(
  staged: readonly StagedFile[],
  id: string | null
): (StagedFile & { previewUrl: string }) | null {
  const open = staged.find(item => item.id === id)
  return open?.previewUrl ? { ...open, previewUrl: open.previewUrl } : null
}

/**
 * The files picked and waiting above the text field, and the one open in the
 * viewer (`viewing`, only a file with a preview). `add` stages files, `remove`
 * takes one out (nothing was sent), `empty` hands them all over once
 * confirmed (their previews now belong to the upload).
 *
 * Used by: useAttachmentSender.
 */
export function useStagedFiles(
  roomId: string,
  report: (problem: string | null) => void,
  /** The focus goes back to the composer when a file is taken out. */
  composerFocus?: RefObject<(() => void) | null>
): {
  staged: readonly StagedFile[]
  viewing: (StagedFile & { previewUrl: string }) | null
  setViewingId: (id: string | null) => void
  add: (files: readonly File[]) => void
  remove: (id: string) => void
  empty: () => void
} {
  const { app } = useChatApp()
  const [staged, setStaged] = useState<readonly StagedFile[]>([])
  // The waiting file open in the viewer
  const [viewingId, setViewingId] = useState<string | null>(null)

  const add = (files: readonly File[]): void => {
    if (files.length === 0) return
    report(null)
    const added = files.map(file => ({
      id: crypto.randomUUID(),
      file,
      previewUrl: hasPreview(file) ? URL.createObjectURL(file) : null,
      info: readMediaInfo(file)
    }))
    setStaged(current => [...current, ...added])
  }

  /** Takes a waiting file out; nothing was sent. */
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
