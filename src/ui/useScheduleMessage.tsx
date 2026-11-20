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

/**
 * « Schedule message » of a room composer (#1185): the entry of the menu of
 * Send, the picker it opens, and the button of the scheduled messages.
 *
 * How it works: keeps the draft handed by the menu while the picker is open
 * (local state; the text stays in the field). Schedule calls the use case:
 * on success the draft is forgotten and the composer restarts empty
 * (`start`, a new `key`), the list is read again and a toast says the date and time; a failure keeps
 * the picker and the draft, and says why in an error toast. The entry is
 * offered only where the server schedules messages, the button only while
 * the list of the room holds some (`useScheduledMessages`).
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
  composer: ReturnType<typeof useMessageActions>['composer']
  /** Told the field emptied (« is typing » stops). */
  onTextChange?: (text: string) => void
  onOpenScheduled?: () => void
}): {
  schedule: ComposerProps['schedule']
  scheduled: ComposerProps['scheduled']
  dialog: ReactElement | null
  /** What the composer starts from, and the `key` that restarts it. */
  start: Pick<ComposerProps, 'initialText' | 'initialPicked'> & { key: string }
} {
  const { t, lang } = useI18n()
  const { app } = useChatApp()
  const { clock } = useDisplayPreferences()
  const { canSchedule, list, refresh } = useScheduledMessages(
    roomId,
    isRoomComposer
  )
  const [draft, setDraft] = useState<{
    text: string
    picked: readonly ComposerSuggestion[]
  } | null>(null)
  const [isBusy, setIsBusy] = useState(false)
  // The composer whose text was scheduled starts again, empty: a new `key`
  // remounts it, and the text its parent read before is no longer its start
  const [emptied, setEmptied] = useState({ key: '', count: 0 })
  const isEmptied = emptied.key === composer.key
  const empty = (): void => {
    composer.onTextChange('')
    composer.onPickedChange([])
    onTextChange?.('')
    setEmptied({ key: composer.key, count: emptied.count + 1 })
  }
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
      { input, mentions: pickedMentions(draft.picked), commands }
    )
    setIsBusy(false)
    if (!result.ok) {
      showScheduleFailed(t, lang, result)
      return
    }
    empty()
    close()
    void refresh()
    showToast({
      message: t('chat.scheduleDone', {
        when: `${formatDay(sendAt, Date.now(), lang)}, ${formatTime(sendAt, lang, clock)}`
      }),
      testId: 'schedule-done-toast'
    })
  }
  const hasScheduled = (list.data?.length ?? 0) > 0
  return {
    schedule:
      isPlainText && canSchedule === true
        ? {
            label: t('chat.scheduleMessage'),
            disabledReason: isEncrypted
              ? t('chat.scheduleEncrypted')
              : undefined,
            onSelect: (text, picked) => {
              setDraft({ text, picked })
            }
          }
        : undefined,
    scheduled:
      hasScheduled && onOpenScheduled
        ? { label: t('chat.scheduledMessages'), onClick: onOpenScheduled }
        : undefined,
    start: isEmptied
      ? {
          key: `${composer.key}:${String(emptied.count)}`,
          initialText: '',
          initialPicked: []
        }
      : {
          key: composer.key,
          initialText: composer.initialText,
          initialPicked: composer.initialPicked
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
