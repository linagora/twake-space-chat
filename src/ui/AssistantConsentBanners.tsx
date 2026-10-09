import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactElement } from 'react'

import { Alert, Button } from '@linagora/twake-mui'

import {
  assistantConsentStatus,
  peopleOf,
  requestsWaitingFor,
  type AssistantConsent
} from '@/domain/assistantConsent'
import { type RoomMemberDetail } from '@/domain/roomManagement'

import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { chatKeys } from './queries'
import { useI18n } from './useI18n'

/**
 * An assistant in an encrypted direct conversation, by the yes of the other
 * member only (D132): the request that waits for the user's answer, the
 * refusal of the other member, the assistant at work with « Remove » for
 * both, and the invitation its owner's client sends once the other member
 * accepted.
 */
export function AssistantConsentBanners({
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
  const [dismissed, setDismissed] = useState<number | null>(null)
  const refresh = (): Promise<void> =>
    queryClient.invalidateQueries({
      queryKey: chatKeys.members(accountKey, roomId)
    })
  const nameOf = (id: string): string =>
    members.find(member => member.userId === id)?.name ?? id
  const memberIds = peopleOf(members, consent)
  const isMember = (id: string): boolean =>
    members.some(member => member.userId === id)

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
    onSettled: refresh
  })
  const remove = useMutation({
    mutationFn: async (input: { assistantId: string; isOwn: boolean }) => {
      const result = await app.assistant.removeAssistant(
        roomId,
        input.assistantId,
        input.isOwn,
        'pointer'
      )
      if (!result.ok) throw new Error(result.error)
    },
    onSettled: refresh
  })

  // The owner's client invites once the other member said yes, once per
  // request: two tabs may both try, the second finds it invited
  const own =
    myBotId === null
      ? null
      : assistantConsentStatus(consent, myBotId, memberIds)
  const invitedFor = useRef<number | null>(null)
  const ownAccepted =
    own?.kind === 'accepted' && myBotId !== null && !isMember(myBotId)
      ? own.request.at
      : null
  useEffect(() => {
    if (ownAccepted === null || invitedFor.current === ownAccepted) return
    invitedFor.current = ownAccepted
    void app.assistant.inviteMyAssistant?.(roomId, 'pointer').then(refresh)
  })

  const waiting = requestsWaitingFor(consent, userId, memberIds)[0]
  // An assistant at work here, brought in by a request of its owner
  const present = consent.requests.find(request =>
    members.some(
      member => member.userId === request.assistantId && !member.isInvited
    )
  )
  const failure = answer.error ?? remove.error

  return (
    <>
      {waiting ? (
        <Alert
          severity="info"
          data-testid="assistant-request"
          action={
            <>
              <Button
                color="inherit"
                size="small"
                disabled={answer.isPending}
                data-testid="assistant-request-refuse"
                onClick={() => {
                  answer.mutate({
                    assistantId: waiting.assistantId,
                    accepted: false
                  })
                }}
              >
                {t('chat.assistantConsent.refuse')}
              </Button>
              <Button
                color="inherit"
                size="small"
                disabled={answer.isPending}
                data-testid="assistant-request-accept"
                onClick={() => {
                  answer.mutate({
                    assistantId: waiting.assistantId,
                    accepted: true
                  })
                }}
              >
                {t('chat.assistantConsent.accept')}
              </Button>
            </>
          }
        >
          {t('chat.assistantConsent.asked', {
            name: nameOf(waiting.requesterId)
          })}
        </Alert>
      ) : null}
      {own?.kind === 'refused' && dismissed !== own.request.at ? (
        <Alert
          severity="info"
          data-testid="assistant-refused"
          onClose={() => {
            setDismissed(own.request.at)
          }}
        >
          {t('chat.assistantConsent.refused', { name: nameOf(own.by) })}
        </Alert>
      ) : null}
      {present ? (
        <Alert
          severity="info"
          data-testid="assistant-present"
          action={
            <Button
              color="inherit"
              size="small"
              disabled={remove.isPending}
              data-testid="assistant-remove"
              onClick={() => {
                remove.mutate({
                  assistantId: present.assistantId,
                  isOwn: present.requesterId === userId
                })
              }}
            >
              {t('chat.assistantConsent.remove')}
            </Button>
          }
        >
          {present.requesterId === userId
            ? t('chat.assistantConsent.presentOwn')
            : t('chat.assistantConsent.present', {
                name: nameOf(present.requesterId)
              })}
        </Alert>
      ) : null}
      {failure ? (
        <Alert severity="error" role="alert">
          {t('chat.actionFailed', {
            reason: describeError(t, failure.message)
          })}
        </Alert>
      ) : null}
    </>
  )
}
