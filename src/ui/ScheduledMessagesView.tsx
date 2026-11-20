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

/** What an action answers: done, or why not. */
type Outcome = { ok: true } | { ok: false; error: string; maxDelayMs?: number }

/** The four actions of a row, each an icon named by its tooltip. */
const ACTIONS = [
  ['edit', 'chat.scheduledEdit', 'scheduled-edit', Pen],
  ['reschedule', 'chat.scheduledChangeTime', 'scheduled-reschedule', Clock],
  ['sendNow', 'chat.scheduledSendNow', 'scheduled-send-now', Send],
  ['cancel', 'chat.scheduledCancel', 'scheduled-cancel', Trash]
] as const
type Action = (typeof ACTIONS)[number][0]

/**
 * What the view shows under its header: loading, the failure with Retry,
 * « No scheduled message », or the messages under the day they go, each
 * with its four actions. In an encrypted room (`isEncrypted`) a line above
 * them says they would go out unencrypted, and only Cancel is left on: the
 * server sends a scheduled message as it was written, in the clear. The
 * three other actions are off too while the room is not known yet
 * (`undefined`).
 *
 * Used by: ScheduledMessagesView.
 */
function ScheduledList({
  messages,
  isFailed,
  isBusy,
  isEncrypted,
  onRetry,
  onAction
}: {
  /** Undefined while the server has not answered. */
  messages: readonly ScheduledMessage[] | undefined
  isFailed: boolean
  isBusy: boolean
  /** Undefined while the rooms are not read yet. */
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
          {/* The wording of the day separators of a conversation */}
          <GroupLabel>{formatDay(day, now, lang)}</GroupLabel>
          <List disablePadding>
            {ofDay.map(message => (
              <ScheduledRow
                key={message.id}
                text={message.text}
                time={formatTime(message.sendAt, lang, clock)}
              >
                {ACTIONS.map(([action, label, testId, icon]) => {
                  // Sending, or scheduling again, would send in the clear
                  const isOff = action !== 'cancel' && isEncrypted !== false
                  return (
                    <IconAction
                      key={action}
                      size="small"
                      label={t(label)}
                      // The reason, as on the entry of the menu of Send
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

/**
 * The actions of the view: `act` runs Send now and Cancel at once and opens
 * the dialog of Edit and Change time, which `save` and `move` complete.
 *
 * How it works: each calls its use case, then reads the list again
 * (`refresh`), done or not: a failure says why in an error toast and the
 * message stays as the server has it. `isBusy` while one runs: no second
 * request. Which dialog is open is local state.
 *
 * Used by: ScheduledMessagesView.
 */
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

/**
 * The messages the user scheduled in a room (#1185), in the main pane in
 * place of the conversation: grouped by day of delivery on the device, the
 * next to go first, each with Edit, Change time, Send now and Cancel.
 *
 * How it works: the list is the server's (`useScheduledMessages`, a
 * TanStack query read again when a message reaches the room); the actions
 * are `useScheduledActions`. Edit and Change time open a dialog first.
 * Whether the room is encrypted is selected from the room list query, so
 * that encryption turned on while the view shows locks the actions.
 *
 * Used by: RoomsScreen (`?scheduled`, `scheduledRoute`).
 */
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
        // A server that schedules nothing holds nothing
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
