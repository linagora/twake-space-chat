import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactElement } from 'react'

import { Button } from '@linagora/twake-mui'

import { type Message } from '@/domain/message'
import { Stack } from '@/ds/Stack/Stack'

import { ConfirmDialog } from './ConfirmDialog'
import { ForwardDialog } from './MessageDialogs'
import { ReasonDialog } from './ReasonDialog'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { useDisplayPreferences } from './displayPreferences'
import { formatDay, formatTime } from './format'
import { permissionsQuery } from './queries'
import { useI18n } from './useI18n'

/**
 * In place of the composer while messages are ticked: copy them (author and
 * time, in timeline order), forward them, delete the ones the user may (their own, and
 * those of others when the power levels allow it),
 * one confirmation. Escape leaves the mode.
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
  const { clock } = useDisplayPreferences()
  const [dialog, setDialog] = useState<'forward' | 'delete' | null>(null)
  const bar = useRef<HTMLDivElement>(null)
  const chosen = messages.filter(message => ids.has(message.id))
  const canRedact = permissions?.canRedact ?? false
  const deletable = chosen.filter(message => message.isOwn || canRedact)
  const count = chosen.length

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

  const track = (action: 'copy' | 'forward' | 'delete'): void => {
    app.tracking.trackUiAction({
      name: 'message_bulk_action',
      roomId,
      action,
      count: action === 'delete' ? deletable.length : count,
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
      <div
        ref={bar}
        role="toolbar"
        aria-label={t('chat.selectionActions')}
        tabIndex={-1}
        data-testid="message-selection-bar"
      >
        <Stack
          direction="row"
          align="center"
          gap={1}
          paddingX={2}
          paddingY={1}
          wrap
        >
          <span role="status" data-testid="message-selection-count">
            {t('chat.selectedMessages', { smart_count: count })}
          </span>
          <Button
            size="small"
            disabled={count === 0}
            data-testid="bulk-copy"
            onClick={() => {
              void copy()
            }}
          >
            {t('chat.copySelected')}
          </Button>
          <Button
            size="small"
            disabled={count === 0}
            data-testid="bulk-forward"
            onClick={() => {
              setDialog('forward')
            }}
          >
            {t('chat.forward')}
          </Button>
          <Button
            size="small"
            color="error"
            disabled={deletable.length === 0}
            data-testid="bulk-delete"
            onClick={() => {
              setDialog('delete')
            }}
          >
            {t('chat.delete')}
          </Button>
          <Button size="small" data-testid="bulk-cancel" onClick={onDone}>
            {t('common.cancel')}
          </Button>
        </Stack>
      </div>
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
