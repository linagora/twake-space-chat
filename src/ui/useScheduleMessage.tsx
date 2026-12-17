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

function useEmptiedComposer(
  composer: RoomComposer,
  onTextChange?: (text: string) => void
): { start: ComposerStart; empty: () => void } {
  const [emptied, setEmptied] = useState({ key: '', count: 0 })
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
  isRoomComposer: boolean
  isPlainText: boolean
  isEncrypted: boolean
  commands: readonly BotCommand[]
  composer: RoomComposer
  onTextChange?: (text: string) => void
  onOpenScheduled?: () => void
}): {
  schedule: ComposerProps['schedule']
  scheduled: ComposerProps['scheduled']
  dialog: ReactElement | null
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
