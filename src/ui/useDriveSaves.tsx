import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useState,
  type ReactElement
} from 'react'

import { type DriveFiles } from '@/application/ports/DriveFiles'
import { IntentDialog } from '@/ds/IntentDialog/IntentDialog'

import { notifyMessageFailed } from './MessageDialogs'
import { useChatApp } from './chatAppContext'
import { chatKeys, driveSavesQuery } from './queries'
import { showToast } from './toasts'
import { useI18n } from './useI18n'

/**
 * « See in Drive » (D904): which attachments of a room were saved
 * to Twake Drive and still are there, and the viewer of Drive for one.
 *
 * How it works: a TanStack Query reads the marks Chat keeps in the room
 * account data once, and asks Drive (LOOKUP) only when there are some; the
 * answer, a map from event id to file id, is fresh for 60 s. A save adds its
 * entry to the cache at once, so the row turns into « See in Drive » without
 * asking Drive again. A read that fails leaves the map empty: « To Twake
 * Drive » stays, no toast. `dialog` shows the viewer, the OPEN intent, in a
 * dialog of Chat, until the viewer closes. `organize` does the same for the
 * folder picker of Drive (MOVE intent) on a file just saved, and says where it
 * went; closing the dialog cancels.
 *
 * Used by: useMessageActions (the Download submenu of a message with a file).
 */
export function useDriveSaves(roomId: string): {
  /** The Drive file of a saved attachment, by event id. */
  fileIdOf: (eventId: string) => string | undefined
  /** Marks a save in the room, and keeps its file when Drive gave it. */
  recordSave: (eventId: string, fileId: string | null) => Promise<void>
  /** Opens the file of the attachment in the viewer of Drive. */
  open: (eventId: string) => void
  /** Opens the folder picker of Drive for a saved file. */
  organize: (fileId: string) => void
  dialog: ReactElement | null
} {
  const { app, accountKey } = useChatApp()
  const { t } = useI18n()
  const queryClient = useQueryClient()
  const driveFiles = app.driveFiles
  const key = chatKeys.driveSaves(accountKey, roomId)
  const { data: files } = useQuery({
    ...driveSavesQuery(app, accountKey, roomId),
    enabled: driveFiles !== null
  })
  const [shown, setShown] = useState<{
    fileId: string
    action: 'open' | 'organize'
  } | null>(null)
  const fileIdOf = useCallback(
    (eventId: string) => files?.get(eventId),
    [files]
  )
  const recordSave = useCallback(
    async (eventId: string, fileId: string | null): Promise<void> => {
      if (fileId !== null) {
        // A read still in flight would overwrite the entry when it lands
        await queryClient.cancelQueries({ queryKey: key })
        queryClient.setQueryData<ReadonlyMap<string, string>>(key, previous =>
          new Map(previous).set(eventId, fileId)
        )
      }
      try {
        await app.messages.markSavedToDrive(roomId, eventId)
      } catch {
        // The save worked; only « See in Drive » after a reload is lost
      }
    },
    [app, key, queryClient, roomId]
  )
  const open = useCallback(
    (eventId: string) => {
      const fileId = files?.get(eventId)
      if (fileId === undefined) return
      app.tracking.trackUiAction({
        name: 'attachment_opened_in_drive',
        roomId,
        input: 'pointer'
      })
      setShown({ fileId, action: 'open' })
    },
    [app, files, roomId]
  )
  const organize = useCallback((fileId: string) => {
    setShown({ fileId, action: 'organize' })
  }, [])
  const dialog =
    shown !== null && driveFiles !== null ? (
      <ShownDriveDialog
        key={shown.action + shown.fileId}
        driveFiles={driveFiles}
        shown={shown}
        onClose={() => {
          setShown(null)
        }}
      />
    ) : null
  return { fileIdOf, recordSave, open, organize, dialog }
}

/** The viewer or the folder picker of Drive for one file, with its words. */
function ShownDriveDialog({
  driveFiles,
  shown,
  onClose
}: {
  driveFiles: DriveFiles
  shown: { fileId: string; action: 'open' | 'organize' }
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const isOpen = shown.action === 'open'
  const organize = async (container: HTMLElement): Promise<void> => {
    const moved = await driveFiles.organizeFile(
      container,
      shown.fileId,
      t('drive.saveTo')
    )
    if (moved) {
      showToast({
        message: t('drive.movedTo', { name: moved.name, path: moved.path }),
        testId: 'message-notice'
      })
    }
  }
  return (
    <DriveFileDialog
      title={t(isOpen ? 'chat.seeInDrive' : 'drive.moveTitle')}
      start={container =>
        isOpen
          ? driveFiles.openFile(container, shown.fileId, {
              onReady: () => undefined
            })
          : organize(container)
      }
      onClose={isFailed => {
        onClose()
        if (isFailed) {
          notifyMessageFailed(
            t(isOpen ? 'chat.openInDriveFailed' : 'drive.moveFailed')
          )
        }
      }}
    />
  )
}

/**
 * An intent of Drive in a dialog of Chat (as the Calendar event of
 * MeetingEventDialog): one Effect asks `start` to show it in the box of the
 * dialog and ends the dialog when it closes or fails.
 */
function DriveFileDialog({
  title,
  start,
  onClose
}: {
  title: string
  start: (container: HTMLElement) => Promise<void>
  onClose: (isFailed: boolean) => void
}): ReactElement {
  const { t } = useI18n()
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  const end = useEffectEvent(onClose)
  const begin = useEffectEvent(start)
  useEffect(() => {
    if (!container) return
    let isCurrent = true
    begin(container)
      .then(() => false)
      .catch(() => true)
      .then(isFailed => {
        if (isCurrent) end(isFailed)
        return undefined
      })
      .catch(() => undefined)
    return () => {
      isCurrent = false
    }
  }, [container])
  return (
    <IntentDialog
      open
      name="drive"
      title={title}
      error={null}
      onClose={() => {
        onClose(false)
      }}
      onContainer={setContainer}
      closeButton={{ label: t('common.close'), isShown: true }}
    />
  )
}
