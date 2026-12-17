import { useQuery } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import { Clock, Icon, Pen, Previous, Send, Trash } from '@linagora/twake-icons'
import { Alert, Button, List } from '@linagora/twake-mui'

import { type ChatApp } from '@/app/createChatApp'
import { type InputMethod } from '@/application/analytics/events'
import { type ScheduledMessage } from '@/domain/scheduledMessage'
import { CenteredState } from '@/ds/CenteredState/CenteredState'
import { DetailPage } from '@/ds/DetailPage/DetailPage'
import { GroupLabel } from '@/ds/GroupLabel/GroupLabel'
import { IconAction } from '@/ds/IconAction/IconAction'
import { Loading } from '@/ds/Loading/Loading'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { ScheduledRow } from '@/ds/ScheduledRow/ScheduledRow'
import { Stack } from '@/ds/Stack/Stack'

import { ScheduleDialog } from './ScheduleDialog'
import { ScheduledEditDialog } from './ScheduledEditDialog'
import { inputOf } from './analyticsCapture'
import { useChatApp } from './chatAppContext'
import { useDisplayPreferences } from './displayPreferences'
import { formatDay, formatTime } from './format'
import { roomListQuery } from './queries'
import { groupByDay } from './scheduleMoment'
import { useI18n } from './useI18n'
import {
  showScheduleFailed,
  useScheduledMessages
} from './useScheduledMessages'

type Outcome = { ok: true } | { ok: false; error: string; maxDelayMs?: number }

const ACTIONS = [
  ['edit', 'chat.scheduledEdit', 'scheduled-edit', Pen],
  ['reschedule', 'chat.scheduledChangeTime', 'scheduled-reschedule', Clock],
  ['sendNow', 'chat.scheduledSendNow', 'scheduled-send-now', Send],
  ['cancel', 'chat.scheduledCancel', 'scheduled-cancel', Trash]
] as const
type Action = (typeof ACTIONS)[number][0]

function ScheduledList({
  messages,
  isFailed,
  isBusy,
  isEncrypted,
  onRetry,
  onAction
}: {
  messages: readonly ScheduledMessage[] | undefined
  isFailed: boolean
  isBusy: boolean
  isEncrypted: boolean | undefined
  onRetry: () => void
  onAction: (
    action: Action,
    message: ScheduledMessage,
    input: InputMethod
  ) => void
}): ReactElement {
  const { t, lang } = useI18n()
  const { clock } = useDisplayPreferences()
  if (isFailed)
    return (
      <CenteredState text={t('chat.scheduledLoadFailed')}>
        <Button
          variant="outlined"
          data-testid="scheduled-retry"
          onClick={onRetry}
        >
          {t('common.retry')}
        </Button>
      </CenteredState>
    )
  if (!messages) return <Loading label={t('common.loading')} />
  if (messages.length === 0)
    return <CenteredState text={t('chat.scheduledEmpty')} />
  const now = Date.now()
  return (
    <>
      {isEncrypted ? (
        <Alert severity="warning" data-testid="scheduled-in-encrypted-room">
          {t('chat.scheduledInEncryptedRoom')}
        </Alert>
      ) : null}
      {groupByDay(messages).map(({ day, messages: ofDay }) => (
        <Stack component="section" key={day} data-testid="scheduled-day">
          <GroupLabel>{formatDay(day, now, lang)}</GroupLabel>
          <List disablePadding>
            {ofDay.map(message => (
              <ScheduledRow
                key={message.id}
                text={message.text}
                time={formatTime(message.sendAt, lang, clock)}
              >
                {ACTIONS.map(([action, label, testId, icon]) => {
                  const isOff = action !== 'cancel' && isEncrypted !== false
                  return (
                    <IconAction
                      key={action}
                      size="small"
                      label={t(label)}
                      tooltip={
                        isOff && isEncrypted
                          ? t('chat.scheduleEncrypted')
                          : undefined
                      }
                      data-testid={testId}
                      disabled={isBusy || isOff}
                      onClick={event => {
                        onAction(action, message, inputOf(event.nativeEvent))
                      }}
                    >
                      <Icon icon={icon} size={20} />
                    </IconAction>
                  )
                })}
              </ScheduledRow>
            ))}
          </List>
        </Stack>
      ))}
    </>
  )
}

type Scheduled = NonNullable<ChatApp['scheduled']>
interface OpenDialog {
  dialog: 'edit' | 'reschedule'
  message: ScheduledMessage
}

function useScheduledActions(refresh: () => Promise<void>): {
  isBusy: boolean
  open: OpenDialog | null
  close: () => void
  act: (action: Action, message: ScheduledMessage, input: InputMethod) => void
  save: (message: ScheduledMessage, text: string, input: InputMethod) => void
  move: (message: ScheduledMessage, sendAt: number, input: InputMethod) => void
} {
  const { t, lang } = useI18n()
  const { app } = useChatApp()
  const [isBusy, setIsBusy] = useState(false)
  const [open, setOpen] = useState<OpenDialog | null>(null)
  const run = async (
    action: (scheduled: Scheduled) => Promise<Outcome>
  ): Promise<void> => {
    if (!app.scheduled) return
    setIsBusy(true)
    const result = await action(app.scheduled)
    if (result.ok) setOpen(null)
    else showScheduleFailed(t, lang, result, 'chat.scheduledActionFailed')
    await refresh()
    setIsBusy(false)
  }
  return {
    isBusy,
    open,
    close: () => {
      setOpen(null)
    },
    act: (action, message, input) => {
      if (action === 'edit' || action === 'reschedule')
        setOpen({ dialog: action, message })
      else if (action === 'sendNow')
        void run(scheduled => scheduled.sendScheduledMessageNow(message, input))
      else
        void run(scheduled => scheduled.cancelScheduledMessage(message, input))
    },
    save: (message, text, input) => {
      void run(scheduled =>
        scheduled.editScheduledMessage(message, text, input)
      )
    },
    move: (message, sendAt, input) => {
      void run(scheduled => scheduled.rescheduleMessage(message, sendAt, input))
    }
  }
}

export function ScheduledMessagesView({
  roomId,
  onBack
}: {
  roomId: string
  onBack: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { canSchedule, list, refresh } = useScheduledMessages(roomId)
  const { data: isEncrypted } = useQuery({
    ...roomListQuery(app, accountKey),
    select: rooms =>
      rooms.find(entry => entry.room.id === roomId)?.room.isEncrypted === true
  })
  const actions = useScheduledActions(refresh)
  const { open } = actions
  return (
    <DetailPage
      data-testid="scheduled-view"
      header={
        <PaneHeader
          level={1}
          focusKey={roomId}
          title={t('chat.scheduledMessages')}
          navigation={
            <IconAction
              label={t('common.back')}
              data-testid="scheduled-back"
              onClick={onBack}
            >
              <Icon icon={Previous} />
            </IconAction>
          }
        />
      }
    >
      <ScheduledList
        messages={canSchedule === false ? [] : list.data}
        isFailed={list.isError}
        isBusy={actions.isBusy}
        isEncrypted={isEncrypted}
        onRetry={() => void list.refetch()}
        onAction={actions.act}
      />
      {open?.dialog === 'edit' ? (
        <ScheduledEditDialog
          initialText={open.message.text}
          isBusy={actions.isBusy}
          onSave={(text, input) => {
            actions.save(open.message, text, input)
          }}
          onCancel={actions.close}
        />
      ) : null}
      {open?.dialog === 'reschedule' ? (
        <ScheduleDialog
          title={t('chat.scheduledChangeTime')}
          initialAt={open.message.sendAt}
          isBusy={actions.isBusy}
          onConfirm={(sendAt, input) => {
            actions.move(open.message, sendAt, input)
          }}
          onCancel={actions.close}
        />
      ) : null}
    </DetailPage>
  )
}
