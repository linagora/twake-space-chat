import { useEffect, useRef, useState, type ReactElement } from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import { Alert, Button } from '@linagora/twake-mui'

import { type Result } from '@/domain/result'
import { IconAction } from '@/ds/IconAction/IconAction'
import { PaneSnackbar } from '@/ds/PaneSnackbar/PaneSnackbar'
import { Stack } from '@/ds/Stack/Stack'

import { ConfirmDialog } from './ConfirmDialog'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { useI18n } from './useI18n'

type BulkAction = 'mark_read' | 'mute' | 'favourite' | 'leave'

/**
 * What to do with the rooms ticked in the list: the single-room use cases in
 * a loop, one confirmation for Leave, one analytics event per action. The
 * count is said to screen readers as it changes; Escape leaves the mode.
 */
export function RoomSelectionBar({
  roomIds,
  canLeave,
  allMuted,
  onDone,
  onLeft
}: {
  roomIds: readonly string[]
  /** False when a direct message is ticked: it is never left (D109). */
  canLeave: boolean
  /** Every ticked room is muted: the button unmutes them. */
  allMuted: boolean
  /** The mode ends: after an action, or Done, or Escape. */
  onDone: () => void
  /** Rooms the user left, so that the screen can move off one that is open. */
  onLeft: (roomIds: readonly string[]) => void
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const [isLeaving, setIsLeaving] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const bar = useRef<HTMLDivElement>(null)
  const count = roomIds.length

  // The menu that started the mode is gone from the row: the focus comes here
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
    each: (roomId: string) => Promise<Result<string>>
  ): void => {
    app.tracking.trackUiAction({
      name: 'room_list_bulk_action',
      action,
      count,
      input: 'pointer'
    })
    void Promise.all(roomIds.map(each)).then(results => {
      const failed = results.find(result => !result.ok)
      if (failed) setFailure(failed.error)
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
              run('mark_read', id => app.rooms.markRoomAsRead(id, 'pointer'))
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
        open={isLeaving}
        title={t('rooms.bulkLeaveTitle', { smart_count: count })}
        text={t('settings.leaveText')}
        confirmLabel={t('settings.leave')}
        onClose={() => {
          setIsLeaving(false)
        }}
        onConfirm={() => {
          run('leave', id => app.rooms.leaveRoom(id, 'pointer'))
        }}
      />
      <PaneSnackbar
        open={failure !== null}
        // An error stays until closed (WCAG 2.2.1)
        onClose={() => {
          setFailure(null)
        }}
      >
        <Alert
          severity="warning"
          onClose={() => {
            setFailure(null)
          }}
        >
          {t('chat.actionFailed', { reason: describeError(t, failure) })}
        </Alert>
      </PaneSnackbar>
    </>
  )
}
