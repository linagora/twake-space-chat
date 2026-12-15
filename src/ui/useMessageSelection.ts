import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState, type RefObject } from 'react'

import { type ChatApp } from '@/app/createChatApp'
import { type Message } from '@/domain/message'

import { notifyMessage, notifyMessageFailed } from './MessageDialogs'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { useDisplayPreferences } from './displayPreferences'
import { downloadAttachment } from './downloadAttachment'
import { formatDay, formatTime } from './format'
import { permissionsQuery, pinsQuery } from './queries'
import { useI18n } from './useI18n'

type BulkAction = 'copy' | 'forward' | 'delete' | 'download'

interface Selection {
  canPin: boolean
  chosen: Message[]
  count: number
  files: Message[]
  deletable: Message[]
  unpin: boolean
  areFiles: boolean
}

/** What the ticked messages allow; pure, so it is read without rendering. */
function readSelection(
  messages: readonly Message[],
  ids: ReadonlySet<string>,
  permissions: { canRedact: boolean } | undefined,
  pins: { messages: readonly Message[]; canChange: boolean } | undefined
): Selection {
  const canRedact = permissions?.canRedact ?? false
  const pinnedIds = new Set(pins?.messages.map(message => message.id))
  const chosen = messages.filter(message => ids.has(message.id))
  const count = chosen.length
  const files = chosen.filter(message => message.attachment !== null)
  return {
    canPin: pins?.canChange ?? false,
    chosen,
    count,
    files,
    deletable: chosen.filter(message => message.isOwn || canRedact),
    unpin: count > 0 && chosen.every(message => pinnedIds.has(message.id)),
    // « 5 files » when every message ticked is one
    areFiles: count > 0 && files.length === count
  }
}

/** The text copied for one message: author and stamp, then its words. */
function copiedLine(message: Message, stamp: string): string {
  const body = message.text === '' ? message.attachment?.name : message.text
  return `${message.senderName}, ${stamp}\n${body ?? ''}`
}

interface Context {
  app: ChatApp
  roomId: string
  t: ReturnType<typeof useI18n>['t']
  lang: ReturnType<typeof useI18n>['lang']
  clock: ReturnType<typeof useDisplayPreferences>['clock']
  selection: Selection
  track: (action: BulkAction) => void
  onDone: () => void
}

function fail(ctx: Context, error: Parameters<typeof describeError>[1]): void {
  notifyMessageFailed(
    ctx.t('chat.actionFailed', { reason: describeError(ctx.t, error) })
  )
}

/** Copies the ticked messages (author and time, timeline order). */
async function copySelected(ctx: Context): Promise<void> {
  const { t, lang, clock } = ctx
  ctx.track('copy')
  const text = ctx.selection.chosen
    .map(message =>
      copiedLine(
        message,
        `${formatDay(message.sentAt, Date.now(), lang)} ${formatTime(message.sentAt, lang, clock)}`
      )
    )
    .join('\n\n')
  try {
    await navigator.clipboard.writeText(text)
    notifyMessage(t('chat.copiedMessages'))
  } catch {
    notifyMessageFailed(t('chat.copyRefused'))
  }
  ctx.onDone()
}

async function downloadSelected(ctx: Context): Promise<void> {
  ctx.track('download')
  for (const message of ctx.selection.files) {
    if (message.attachment) {
      await downloadAttachment(
        ctx.app,
        ctx.roomId,
        message.id,
        message.attachment
      )
    }
  }
  ctx.onDone()
}

async function pinSelected(ctx: Context): Promise<void> {
  const { chosen, unpin } = ctx.selection
  const result = await ctx.app.messages.setPinned(
    ctx.roomId,
    chosen.map(message => message.id),
    !unpin,
    'pointer'
  )
  if (!result.ok) fail(ctx, result.error)
  ctx.onDone()
}

async function removeSelected(ctx: Context): Promise<void> {
  ctx.track('delete')
  const results = await Promise.all(
    ctx.selection.deletable.map(message =>
      ctx.app.messages.deleteMessage(ctx.roomId, message.id, 'pointer', {
        own: message.isOwn
      })
    )
  )
  const failed = results.find(result => !result.ok)
  if (failed) fail(ctx, failed.error)
  ctx.onDone()
}

/** Escape leaves the mode, except while a dialog is open. */
function useEscapeToLeave(isBlocked: boolean, onDone: () => void): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !isBlocked) onDone()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [isBlocked, onDone])
}

/**
 * State and actions of the message selection bar: what the ticked messages
 * allow (forward, download, pin or unpin, delete), the bulk actions with their
 * tracking, the open dialog, the focus of the bar and Escape to leave.
 *
 * How it works: everything derived is computed during render from the props
 * and two queries (permissions, pins); the one local state is the open dialog.
 * An Effect focuses the bar once, another (`useEscapeToLeave`) listens to
 * Escape on the window.
 * Used by: MessageSelectionBar.
 */
export function useMessageSelection({
  roomId,
  messages,
  ids,
  onDone
}: {
  roomId: string
  /** Every message of the list, in timeline order. */
  messages: readonly Message[]
  ids: ReadonlySet<string>
  onDone: () => void
}): Selection & {
  bar: RefObject<HTMLDivElement | null>
  dialog: 'forward' | 'delete' | null
  setDialog: (dialog: 'forward' | 'delete' | null) => void
  track: (action: BulkAction) => void
  copy: () => Promise<void>
  download: () => Promise<void>
  pin: () => Promise<void>
  remove: () => Promise<void>
} {
  const { t, lang } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data: permissions } = useQuery(
    permissionsQuery(app, accountKey, roomId)
  )
  const { data: pins } = useQuery(pinsQuery(app, accountKey, roomId))
  const { clock } = useDisplayPreferences()
  const [dialog, setDialog] = useState<'forward' | 'delete' | null>(null)
  const bar: RefObject<HTMLDivElement | null> = useRef(null)
  const selection = readSelection(messages, ids, permissions, pins)

  // The menu that started the mode is gone: the focus comes here
  useEffect(() => {
    bar.current?.focus()
  }, [])
  useEscapeToLeave(dialog !== null, onDone)

  const track = (action: BulkAction): void => {
    app.tracking.trackUiAction({
      name: 'message_bulk_action',
      roomId,
      action,
      count: {
        copy: selection.count,
        forward: selection.count,
        delete: selection.deletable.length,
        download: selection.files.length
      }[action],
      input: 'pointer'
    })
  }
  const ctx: Context = {
    app,
    roomId,
    t,
    lang,
    clock,
    selection,
    track,
    onDone
  }

  return {
    ...selection,
    bar,
    dialog,
    setDialog,
    track,
    copy: () => copySelected(ctx),
    download: () => downloadSelected(ctx),
    pin: () => pinSelected(ctx),
    remove: () => removeSelected(ctx)
  }
}
