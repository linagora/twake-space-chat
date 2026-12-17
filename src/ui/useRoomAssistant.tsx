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
  myBotId: string | null
  offer: 'invite' | 'pending' | null
  openPrivacy: () => void
  banners: BannerItem[]
  isAssistantRoom: boolean
  hasAssistant: boolean
  privacyDialog: ReactElement | null
  requestCard: ReactElement | null
}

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
  const isEncryptedRoom = isEncryptedConversation(listedRoom)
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
