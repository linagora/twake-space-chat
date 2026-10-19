import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactElement } from 'react'

import { Copy, Download, Icon, Pin, Share, Trash } from '@linagora/twake-icons'
import { Button } from '@linagora/twake-mui'

import { type Message } from '@/domain/message'
import { SelectionBar } from '@/ds/SelectionBar/SelectionBar'

import { ConfirmDialog } from './ConfirmDialog'
import { ForwardDialog } from './MessageDialogs'
import { ReasonDialog } from './ReasonDialog'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { useDisplayPreferences } from './displayPreferences'
import { downloadAttachment } from './downloadAttachment'
import { formatDay, formatTime } from './format'
import { permissionsQuery, pinsQuery } from './queries'
import { useI18n } from './useI18n'

/**
 * At the top of the conversation while messages are ticked, a dark bar as the
 * mockup (D183): forward them, download the files, copy them (author and
 * time, in timeline order), pin them (or unpin them when all are pinned) in
 * one update when the user may, delete the ones the user may (their own, and
 * those of others when the power levels allow it), one confirmation. The
 * cross, or Escape, leaves the mode.
 */
export function MessageSelectionBar({
  roomId,
  messages,
  ids,
  onDone,
  notify
}: {
  roomId: string
  /** Every message of the list, in timeline order. */
  messages: readonly Message[]
  ids: ReadonlySet<string>
  onDone: () => void
  notify: (text: string) => void
}): ReactElement {
  const { t, lang } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data: permissions } = useQuery(
    permissionsQuery(app, accountKey, roomId)
  )
  const { data: pins } = useQuery(pinsQuery(app, accountKey, roomId))
  const { clock } = useDisplayPreferences()
  const [dialog, setDialog] = useState<'forward' | 'delete' | null>(null)
  const bar = useRef<HTMLDivElement>(null)
  const chosen = messages.filter(message => ids.has(message.id))
  const canRedact = permissions?.canRedact ?? false
  const deletable = chosen.filter(message => message.isOwn || canRedact)
  const count = chosen.length
  const pinnedIds = new Set(pins?.messages.map(message => message.id))
  const unpin = count > 0 && chosen.every(message => pinnedIds.has(message.id))
  const files = chosen.filter(message => message.attachment !== null)
  // « 5 files » when every message ticked is one
  const areFiles = count > 0 && files.length === count

  // The menu that started the mode is gone: the focus comes here
  useEffect(() => {
    bar.current?.focus()
  }, [])
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && dialog === null) onDone()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [dialog, onDone])

  const track = (action: 'copy' | 'forward' | 'delete' | 'download'): void => {
    app.tracking.trackUiAction({
      name: 'message_bulk_action',
      roomId,
      action,
      count:
        action === 'delete'
          ? deletable.length
          : action === 'download'
            ? files.length
            : count,
      input: 'pointer'
    })
  }
  const copy = async (): Promise<void> => {
    track('copy')
    const text = chosen
      .map(
        message =>
          `${message.senderName}, ${formatDay(message.sentAt, Date.now(), lang)} ${formatTime(message.sentAt, lang, clock)}\n${
            message.text === ''
              ? (message.attachment?.name ?? '')
              : message.text
          }`
      )
      .join('\n\n')
    try {
      await navigator.clipboard.writeText(text)
      notify(t('chat.copiedMessages'))
    } catch {
      notify(t('chat.copyRefused'))
    }
    onDone()
  }
  const download = async (): Promise<void> => {
    track('download')
    for (const message of files) {
      if (message.attachment) {
        await downloadAttachment(app, roomId, message.id, message.attachment)
      }
    }
    onDone()
  }
  const pin = async (): Promise<void> => {
    const result = await app.messages.setPinned(
      roomId,
      chosen.map(message => message.id),
      !unpin,
      'pointer'
    )
    if (!result.ok) {
      notify(t('chat.actionFailed', { reason: describeError(t, result.error) }))
    }
    onDone()
  }
  const remove = async (reason?: string): Promise<void> => {
    track('delete')
    const results = await Promise.all(
      deletable.map(message =>
        app.messages.deleteMessage(roomId, message.id, 'pointer', {
          own: message.isOwn,
          // Only a moderator removing the message of someone else gives one
          reason: message.isOwn ? undefined : reason
        })
      )
    )
    const failed = results.find(result => !result.ok)
    if (failed) {
      notify(t('chat.actionFailed', { reason: describeError(t, failed.error) }))
    }
    onDone()
  }

  return (
    <>
      <SelectionBar
        barRef={bar}
        label={t('chat.selectionActions')}
        data-testid="message-selection-bar"
        count={
          areFiles
            ? t('chat.selectedFiles', { smart_count: count })
            : t('chat.selectedMessages', { smart_count: count })
        }
        closeLabel={t('common.close')}
        onClose={onDone}
      >
        <Button
          size="small"
          color="inherit"
          disabled={count === 0}
          startIcon={<Icon icon={Share} size={16} />}
          data-testid="bulk-forward"
          onClick={() => {
            setDialog('forward')
          }}
        >
          {t('chat.forward')}
        </Button>
        {files.length > 0 ? (
          <Button
            size="small"
            color="inherit"
            startIcon={<Icon icon={Download} size={16} />}
            data-testid="bulk-download"
            onClick={() => {
              void download()
            }}
          >
            {t('chat.downloadSelected')}
          </Button>
        ) : null}
        <Button
          size="small"
          color="inherit"
          disabled={count === 0}
          startIcon={<Icon icon={Copy} size={16} />}
          data-testid="bulk-copy"
          onClick={() => {
            void copy()
          }}
        >
          {t('chat.copySelected')}
        </Button>
        {pins?.canChange ? (
          <Button
            size="small"
            color="inherit"
            disabled={count === 0}
            startIcon={<Icon icon={Pin} size={16} />}
            data-testid="bulk-pin"
            onClick={() => {
              void pin()
            }}
          >
            {unpin ? t('chat.unpin') : t('chat.pin')}
          </Button>
        ) : null}
        <Button
          size="small"
          color="inherit"
          disabled={deletable.length === 0}
          startIcon={<Icon icon={Trash} size={16} />}
          data-testid="bulk-delete"
          onClick={() => {
            setDialog('delete')
          }}
        >
          {t('chat.delete')}
        </Button>
      </SelectionBar>
      {dialog === 'forward' ? (
        <ForwardDialog
          roomId={roomId}
          messages={chosen}
          onClose={() => {
            setDialog(null)
          }}
          onDone={text => {
            track('forward')
            notify(text)
            onDone()
          }}
        />
      ) : null}
      {dialog === 'delete' && deletable.some(message => !message.isOwn) ? (
        <ReasonDialog
          title={t('chat.bulkDeleteTitle', { smart_count: deletable.length })}
          text={t('chat.bulkDeleteOthersText')}
          label={t('chat.deleteReason')}
          confirmLabel={t('chat.delete')}
          onClose={() => {
            setDialog(null)
          }}
          onConfirm={reason => {
            void remove(reason.trim() || undefined)
          }}
        />
      ) : (
        <ConfirmDialog
          open={dialog === 'delete'}
          title={t('chat.bulkDeleteTitle', { smart_count: deletable.length })}
          text={t('chat.bulkDeleteText')}
          confirmLabel={t('chat.delete')}
          onClose={() => {
            setDialog(null)
          }}
          onConfirm={() => {
            void remove()
          }}
        />
      )}
    </>
  )
}
