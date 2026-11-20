import { useState, type ReactElement } from 'react'

import { type InputMethod } from '@/application/analytics/events'
import { type BotCommand } from '@/domain/botCommand'
import {
  type ComposerProps,
  type ComposerSuggestion
} from '@/ds/Composer/Composer'

import { ScheduleDialog } from './ScheduleDialog'
import { useChatApp } from './chatAppContext'
import { useDisplayPreferences } from './displayPreferences'
import { formatDay, formatTime } from './format'
import { pickedMentions } from './pickedMentions'
import { showToast } from './toasts'
import { useI18n } from './useI18n'
import { type useMessageActions } from './useMessageActions'
import {
  showScheduleFailed,
  useScheduledMessages
} from './useScheduledMessages'

type RoomComposer = ReturnType<typeof useMessageActions>['composer']
type ComposerStart = Pick<ComposerProps, 'initialText' | 'initialPicked'> & {
  key: string
}

/**
 * What the composer starts from, and `empty`, which restarts it with no
 * text once its text was scheduled.
 *
 * How it works: the Composer reads its text only when it mounts, so
 * emptying it is a new `key` (React remounts it). The text its parent read
 * before is then stale: the start is empty until the parent changes the
 * key itself (a correction, a draft given back). The draft is told too.
 *
 * Used by: useScheduleMessage.
 */
function useEmptiedComposer(
  composer: RoomComposer,
  onTextChange?: (text: string) => void
): { start: ComposerStart; empty: () => void } {
  const [emptied, setEmptied] = useState({ key: '', count: 0 })
  // The parent moved to another text (a correction): the mark goes, or the
  // same key coming back would hide the draft typed since. State adjusted
  // during render, no Effect
  if (emptied.key !== '' && emptied.key !== composer.key)
    setEmptied({ key: '', count: emptied.count })
  const empty = (): void => {
    composer.onTextChange('')
    composer.onPickedChange([])
    onTextChange?.('')
    setEmptied({ key: composer.key, count: emptied.count + 1 })
  }
  const start =
    emptied.key === composer.key
      ? {
          key: `${composer.key}:${String(emptied.count)}`,
          initialText: '',
          initialPicked: []
        }
      : {
          key: composer.key,
          initialText: composer.initialText,
          initialPicked: composer.initialPicked
        }
  return { start, empty }
}

/**
 * The picker of the composer: `open` takes the draft the menu hands over,
 * `dialog` is the picker while it is open.
 *
 * How it works: the draft is local state while the picker shows (the text
 * stays in the field). Schedule calls the use case, as an answer to the
 * message being answered (`reply`): done, the picker closes, the reply bar
 * goes as after a send, `onDone` runs and a toast says the date and time; a
 * failure keeps the picker, the draft and the reply bar and says why in an
 * error toast.
 *
 * Used by: useScheduleMessage.
 */
function useSchedulePicker(
  roomId: string,
  commands: readonly BotCommand[],
  reply: RoomComposer['reply'],
  onDone: () => void
): {
  open: (text: string, picked: readonly ComposerSuggestion[]) => void
  dialog: ReactElement | null
} {
  const { t, lang } = useI18n()
  const { app } = useChatApp()
  const { clock } = useDisplayPreferences()
  const [draft, setDraft] = useState<{
    text: string
    picked: readonly ComposerSuggestion[]
  } | null>(null)
  const [isBusy, setIsBusy] = useState(false)
  const close = (): void => {
    setDraft(null)
  }
  const confirm = async (sendAt: number, input: InputMethod): Promise<void> => {
    if (!draft || !app.scheduled) return
    setIsBusy(true)
    const result = await app.scheduled.scheduleMessage(
      roomId,
      draft.text,
      sendAt,
      {
        input,
        replyToId: reply.id,
        mentions: pickedMentions(draft.picked),
        commands
      }
    )
    setIsBusy(false)
    if (!result.ok) {
      showScheduleFailed(t, lang, result)
      return
    }
    close()
    reply.clear()
    onDone()
    showToast({
      message: t('chat.scheduleDone', {
        when: `${formatDay(sendAt, Date.now(), lang)}, ${formatTime(sendAt, lang, clock)}`
      }),
      testId: 'schedule-done-toast'
    })
  }
  return {
    open: (text, picked) => {
      setDraft({ text, picked })
    },
    dialog: draft ? (
      <ScheduleDialog
        title={t('chat.scheduleMessage')}
        isBusy={isBusy}
        onConfirm={(sendAt, input) => {
          void confirm(sendAt, input)
        }}
        onCancel={close}
      />
    ) : null
  }
}

/**
 * « Schedule message » of a room composer (#1185): the entry of the menu of
 * Send, the picker it opens, and the button of the scheduled messages.
 *
 * How it works: puts three hooks together. `useSchedulePicker` asks for the
 * moment and schedules; once done the composer restarts empty
 * (`useEmptiedComposer`: `start`, a new `key`) and the list is read again.
 * The entry is offered only where the server schedules messages, the button
 * only while the list of the room holds some (`useScheduledMessages`).
 *
 * Used by: ConversationComposer.
 */
export function useScheduleMessage({
  roomId,
  isRoomComposer,
  isPlainText,
  isEncrypted,
  commands,
  composer,
  onTextChange,
  onOpenScheduled
}: {
  roomId: string
  /** The room's own composer: a thread has neither entry nor button. */
  isRoomComposer: boolean
  /** No file waiting, no correction: the entry shows (as D714). */
  isPlainText: boolean
  /** Delayed events go out in the clear: the entry is shown disabled. */
  isEncrypted: boolean
  commands: readonly BotCommand[]
  /** The composer of the conversation: its key, its draft. */
  composer: RoomComposer
  /** Told the field emptied (« is typing » stops). */
  onTextChange?: (text: string) => void
  onOpenScheduled?: () => void
}): {
  schedule: ComposerProps['schedule']
  scheduled: ComposerProps['scheduled']
  dialog: ReactElement | null
  /** What the composer starts from, and the `key` that restarts it. */
  start: ComposerStart
} {
  const { t } = useI18n()
  const { canSchedule, list, refresh } = useScheduledMessages(
    roomId,
    isRoomComposer
  )
  const { start, empty } = useEmptiedComposer(composer, onTextChange)
  const picker = useSchedulePicker(roomId, commands, composer.reply, () => {
    empty()
    void refresh()
  })
  const hasScheduled = (list.data?.length ?? 0) > 0
  return {
    schedule:
      isPlainText && canSchedule === true
        ? {
            label: t('chat.scheduleMessage'),
            disabledReason: isEncrypted
              ? t('chat.scheduleEncrypted')
              : undefined,
            onSelect: picker.open
          }
        : undefined,
    scheduled:
      hasScheduled && onOpenScheduled
        ? { label: t('chat.scheduledMessages'), onClick: onOpenScheduled }
        : undefined,
    start,
    dialog: picker.dialog
  }
}
