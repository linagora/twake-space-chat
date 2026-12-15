import { useMutation, useQueryClient } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { Alert, Button } from '@linagora/twake-mui'

import {
  assistantConsentStatus,
  peopleOf,
  requestsWaitingFor,
  type AssistantConsent
} from '@/domain/assistantConsent'
import { type RoomMemberDetail } from '@/domain/roomManagement'
import { AssistantIcon } from '@/ds/AssistantIcon/AssistantIcon'
import { RequestCard } from '@/ds/RequestCard/RequestCard'

import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { chatKeys } from './queries'
import { useI18n } from './useI18n'

/**
 * The request of an assistant, in the conversation below its messages
 * (D132): « Yes » / « No » for a member whose answer it waits for, and to its
 * owner what it waits for.
 */
export function AssistantRequestCard({
  roomId,
  consent,
  members,
  myBotId
}: {
  roomId: string
  consent: AssistantConsent
  members: readonly RoomMemberDetail[]
  /** The assistant of the user, null without one. */
  myBotId: string | null
}): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey, userId } = useChatApp()
  const queryClient = useQueryClient()
  const nameOf = (id: string): string =>
    members.find(member => member.userId === id)?.name ?? id
  const memberIds = peopleOf(members, consent)

  const answer = useMutation({
    mutationFn: async (input: { assistantId: string; accepted: boolean }) => {
      const result = await app.assistant.answerAssistantRequest(
        roomId,
        input.assistantId,
        input.accepted,
        'pointer'
      )
      if (!result.ok) throw new Error(result.error)
    },
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: chatKeys.members(accountKey, roomId)
      })
  })

  const cancel = useMutation({
    mutationFn: async (assistantId: string) => {
      const result = await app.assistant.removeAssistant(
        roomId,
        assistantId,
        true,
        'pointer'
      )
      if (!result.ok) throw new Error(result.error)
    },
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: chatKeys.members(accountKey, roomId)
      })
  })

  const waiting = requestsWaitingFor(consent, userId, memberIds)[0]
  const own =
    myBotId === null
      ? null
      : assistantConsentStatus(consent, myBotId, memberIds)
  const icon = <AssistantIcon />

  if (waiting) {
    const name = nameOf(waiting.requesterId)
    return (
      <>
        <RequestCard
          testId="assistant-request"
          icon={icon}
          title={t('chat.assistantConsent.askedTitle', { name })}
          help={t('chat.assistantConsent.askedHelp', { name })}
          actions={(
            [
              ['accept', true],
              ['refuse', false]
            ] as const
          ).map(([key, accepted]) => (
            <Button
              key={key}
              variant="outlined"
              color="inherit"
              size="small"
              disabled={answer.isPending}
              data-testid={`assistant-request-${key}`}
              onClick={() => {
                answer.mutate({ assistantId: waiting.assistantId, accepted })
              }}
            >
              {t(`chat.assistantConsent.${key}`)}
            </Button>
          ))}
        />
        {answer.error ? (
          <Alert severity="error" role="alert">
            {t('chat.actionFailed', {
              reason: describeError(t, answer.error.message)
            })}
          </Alert>
        ) : null}
      </>
    )
  }
  if (own?.kind === 'pending') {
    return (
      <>
        <RequestCard
          testId="assistant-request-own"
          icon={icon}
          title={t('chat.assistantConsent.ownTitle')}
          help={t('chat.assistantConsent.ownHelp', {
            names: own.waitingFor.map(nameOf).join(', ')
          })}
          actions={
            <Button
              variant="outlined"
              color="inherit"
              size="small"
              disabled={cancel.isPending}
              data-testid="assistant-request-cancel"
              onClick={() => {
                cancel.mutate(own.request.assistantId)
              }}
            >
              {t('chat.assistantConsent.cancel')}
            </Button>
          }
        />
        {cancel.error ? (
          <Alert severity="error" role="alert">
            {t('chat.actionFailed', {
              reason: describeError(t, cancel.error.message)
            })}
          </Alert>
        ) : null}
      </>
    )
  }
  return null
}
