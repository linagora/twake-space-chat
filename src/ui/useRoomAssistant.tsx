import { type ReactElement, useState } from 'react'

import {
  assistantOfferIn,
  hasAssistantIn,
  isEncryptedConversation
} from '@/domain/conversationView'
import { type BannerItem } from '@/ds/BannerStack/BannerStack'

import { useAssistantConsentBanners } from './AssistantConsentBanners'
import { AssistantPrivacyDialog } from './AssistantPrivacyDialog'
import { AssistantRequestCard } from './AssistantRequestCard'
import { useChatApp } from './chatAppContext'
import { type ConversationRoom } from './useConversationRoom'
import { useIsMyAssistant, useMyBot } from './useMyBot'

interface RoomAssistant {
  /** The user's own assistant, null without one. */
  myBotId: string | null
  /** What the owner is offered: to ask for it, or the wait (D128, D132). */
  offer: 'invite' | 'pending' | null
  /** Opens the warning before the assistant is asked for. */
  openPrivacy: () => void
  /** The notices of the others' consent (D356). */
  banners: BannerItem[]
  /** The direct room of the user's own assistant. */
  isAssistantRoom: boolean
  /** An assistant someone brought in reads along. */
  hasAssistant: boolean
  privacyDialog: ReactElement | null
  /** The requests to bring an assistant in, in an encrypted room. */
  requestCard: ReactElement | null
}

/**
 * The user's assistant in the open room: whether it is the assistant's own
 * room, whether the owner may ask to bring it in, the notices of the others'
 * consent, and the dialog that warns before asking (D128, D132, D142).
 *
 * How it works: reads the user's bot (`useMyBot`) and the consent written in
 * the room, applies `assistantOfferIn` and `hasAssistantIn`, and keeps the
 * open state of the privacy dialog. The dialog and the request card come as
 * elements, null when they have nothing to show.
 *
 * Used by: ChatPane (the header, the bar of notices, the timeline).
 */
export function useRoomAssistant(
  roomId: string,
  room: Pick<
    ConversationRoom,
    'view' | 'listedRoom' | 'permissions' | 'members'
  >
): RoomAssistant {
  const assistant = useIsMyAssistant()
  const { app } = useChatApp()
  const { listedRoom, members } = room
  // An encrypted room, direct or channel: its assistant comes on request
  // only, once everyone else accepted (D132, D142)
  const isEncryptedRoom = isEncryptedConversation(listedRoom)
  // Its owner may ask to bring their assistant in, warned first; it comes
  // in once the other member accepted (D128, D132)
  const myBotId = useMyBot()?.userId ?? null
  const consent = room.view?.info.assistantConsent ?? {
    requests: [],
    answers: []
  }
  const offer = assistantOfferIn({
    isEncrypted: isEncryptedRoom,
    myBotId,
    permissions: room.permissions,
    members,
    consent
  })
  const [isPrivacyOpen, setIsPrivacyOpen] = useState(false)
  const openPrivacy = (): void => {
    app.tracking.trackUiAction({
      name: 'assistant_privacy_opened',
      roomId,
      input: 'pointer'
    })
    setIsPrivacyOpen(true)
  }
  // One bar of notices under the header, the most urgent first (D356)
  const banners = useAssistantConsentBanners({
    isOn: isEncryptedRoom,
    roomId,
    consent,
    members,
    myBotId,
    ...(offer === 'invite' ? { onInviteOwn: openPrivacy } : {})
  })
  return {
    myBotId,
    offer,
    openPrivacy,
    banners,
    isAssistantRoom: assistant.isRoom(roomId),
    hasAssistant: hasAssistantIn(listedRoom, consent, members),
    privacyDialog: isPrivacyOpen ? (
      <AssistantPrivacyDialog
        roomId={roomId}
        onClose={() => {
          setIsPrivacyOpen(false)
        }}
      />
    ) : null,
    requestCard: isEncryptedRoom ? (
      <AssistantRequestCard
        roomId={roomId}
        consent={consent}
        members={members}
        myBotId={myBotId}
      />
    ) : null
  }
}
