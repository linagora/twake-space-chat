import { useEffect, useRef, useState, type ReactElement } from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import { Button } from '@linagora/twake-mui'

import { type Result } from '@/domain/result'
import { IconAction } from '@/ds/IconAction/IconAction'
import { Stack } from '@/ds/Stack/Stack'

import { ConfirmDialog } from './ConfirmDialog'
import { useChatApp } from './chatAppContext'
import { showActionFailed } from './toasts'
import { undoableAll } from './undoable'
import { useI18n } from './useI18n'

type BulkAction = 'mark_read' | 'mute' | 'favourite' | 'leave'

export function RoomSelectionBar({
  roomIds,
  spaceIds,
  canLeave,
  allMuted,
  onDone,
  onLeft
}: {
  roomIds: readonly string[]
  spaceIds: readonly string[]
  canLeave: boolean
  allMuted: boolean
  onDone: () => void
  onLeft: (roomIds: readonly string[]) => void
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const [isLeaving, setIsLeaving] = useState(false)
  const bar = useRef<HTMLDivElement>(null)
  const count = roomIds.length

  useEffect(() => {
    bar.current?.focus()
  }, [])
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !isLeaving) onDone()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [isLeaving, onDone])

  const run = (
    action: BulkAction,
    each: (roomId: string, isPageClosing?: boolean) => Promise<Result<string>>
  ): void => {
    app.tracking.trackUiAction({
      name: 'room_list_bulk_action',
      action,
      count,
      input: 'pointer'
    })
    const sent =
      action === 'leave'
        ? undoableAll(
            t,
            t('undo.leaveMany', { smart_count: count }),
            roomIds.map(id => isPageClosing => each(id, isPageClosing))
          )
        : Promise.all(roomIds.map(id => each(id)))
    void sent.then(results => {
      const failed = results.find(result => !result.ok)
      if (failed) showActionFailed(t, failed.error)
      if (action === 'leave') {
        onLeft(roomIds.filter((_, index) => results[index]?.ok))
      }
      onDone()
      return results
    })
  }

  return (
    <>
      <div
        ref={bar}
        role="toolbar"
        aria-label={t('rooms.selectionActions')}
        tabIndex={-1}
        data-testid="room-selection-bar"
      >
        <Stack
          direction="row"
          align="center"
          gap={1}
          paddingX={2}
          paddingY={1}
          wrap
        >
          <IconAction
            size="small"
            label={t('rooms.selectDone')}
            data-testid="bulk-done"
            onClick={onDone}
          >
            <Icon icon={Cross} size={16} />
          </IconAction>
          <span role="status" data-testid="room-selection-count">
            {t('rooms.selected', { smart_count: count })}
          </span>
          <Button
            size="small"
            disabled={count === 0}
            data-testid="bulk-mark-read"
            onClick={() => {
              run('mark_read', id =>
                spaceIds.includes(id)
                  ? app.rooms.markSpaceAsRead(id, 'pointer')
                  : app.rooms.markRoomAsRead(id, 'pointer')
              )
            }}
          >
            {t('rooms.markRead')}
          </Button>
          <Button
            size="small"
            disabled={count === 0}
            data-testid="bulk-mute"
            onClick={() => {
              run('mute', id =>
                app.rooms.setNotificationLevel(
                  id,
                  allMuted ? 'all' : 'none',
                  'pointer'
                )
              )
            }}
          >
            {allMuted ? t('rooms.unmute') : t('rooms.bulkMute')}
          </Button>
          <Button
            size="small"
            disabled={count === 0}
            data-testid="bulk-favourite"
            onClick={() => {
              run('favourite', id =>
                app.rooms.setRoomTag(id, 'favourite', 'pointer')
              )
            }}
          >
            {t('rooms.bulkFavourite')}
          </Button>
          <Button
            size="small"
            color="error"
            disabled={count === 0 || !canLeave}
            data-testid="bulk-leave"
            onClick={() => {
              setIsLeaving(true)
            }}
          >
            {t('settings.leave')}
          </Button>
        </Stack>
      </div>
      <ConfirmDialog
        data-testid="leave-rooms-confirm"
        open={isLeaving}
        title={t('rooms.bulkLeaveTitle', { smart_count: count })}
        text={t('settings.leaveText')}
        confirmLabel={t('settings.leave')}
        onClose={() => {
          setIsLeaving(false)
        }}
        onConfirm={() => {
          run('leave', (id, isPageClosing) =>
            app.rooms.leaveRoom(id, 'pointer', { isPageClosing })
          )
        }}
      />
    </>
  )
}
