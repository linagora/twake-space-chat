import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'

import { Box, Button } from '@linagora/twake-mui'

import {
  assistantConsentStatus,
  peopleOf,
  presentRequest,
  type AssistantConsent
} from '@/domain/assistantConsent'
import { type RoomMemberDetail } from '@/domain/roomManagement'
import { type BannerItem } from '@/ds/BannerStack/BannerStack'

import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { chatKeys } from './queries'
import { useI18n } from './useI18n'

/**
 * An assistant in an encrypted conversation, by the yes of the other
 * members only (D132; the request itself is `AssistantRequestCard`): the
 * refusal of another member, the assistant at work with « Remove » for
 * both, and the invitation its owner's client sends once the other member
 * accepted. As notices of the one bar under the header (D356): the
 * failure first, then the assistant at work, then the refusal.
 */
export function useAssistantConsentBanners({
  isOn,
  roomId,
  consent,
  members,
  myBotId,
  onInviteOwn
}: {
  /** False where no one's yes is asked: no notice, no invitation. */
  isOn: boolean
  roomId: string
  consent: AssistantConsent
  members: readonly RoomMemberDetail[]
  /** The assistant of the user, null without one. */
  myBotId: string | null
  /**
   * Opens the warning that brings the assistant of the user in (D128); absent
   * when the user may not, or has asked already.
   */
  onInviteOwn?: () => void
}): BannerItem[] {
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
    myBotId === null || !isOn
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

  // An assistant at work here, brought in by a request of its owner
  const present = isOn ? presentRequest(consent, members) : null
  const failure = remove.error
  const items: BannerItem[] = []

  if (failure) {
    items.push({
      key: 'assistant-failure',
      priority: 0,
      content: (
        <Box role="alert">
          {t('chat.actionFailed', {
            reason: describeError(t, failure.message)
          })}
        </Box>
      ),
      onClose: () => {
        remove.reset()
      }
    })
  }
  if (present) {
    items.push({
      key: 'assistant-present',
      priority: 1,
      'data-testid': 'assistant-present',
      content:
        present.requesterId === userId
          ? t('chat.assistantConsent.presentOwn')
          : t('chat.assistantConsent.present', {
              name: nameOf(present.requesterId)
            }),
      actions: (
        <>
          {present.requesterId !== userId &&
          onInviteOwn &&
          own?.kind !== 'refused' ? (
            <Button
              size="small"
              data-testid="assistant-invite-own-button"
              onClick={onInviteOwn}
            >
              {t('chat.assistantConsent.inviteOwn')}
            </Button>
          ) : null}
          <Button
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
        </>
      )
    })
  }
  if (own?.kind === 'refused' && dismissed !== own.request.at) {
    const at = own.request.at
    items.push({
      key: 'assistant-refused',
      priority: 2,
      'data-testid': 'assistant-refused',
      content: t('chat.assistantConsent.refused', { name: nameOf(own.by) }),
      onClose: () => {
        setDismissed(at)
      }
    })
  }
  return items
}
