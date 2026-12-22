import { type ReactElement } from 'react'

import { Alert, useMediaQuery, useTheme } from '@linagora/twake-mui'

import { offersAddContact } from '@/domain/conversationView'
import { type BannerItem, BannerStack } from '@/ds/BannerStack/BannerStack'
import { FloatingBars, FloatingTop } from '@/ds/FloatingTop/FloatingTop'

import { contactNameOf } from './ContactBookAction'
import { useAddContactMenuItem } from './DirectBanners'
import { useConversationBanner } from './FormerConversations'
import { PinnedBar } from './PinnedBar'
import { RoomSearchBand } from './RoomSearchBand'
import { OngoingCallBanner } from './calls/CallEntry'
import { useChatApp } from './chatAppContext'
import { type RoomSearchMatches } from './roomSearchMatches'
import { type ConversationRoom } from './useConversationRoom'
import { useI18n } from './useI18n'

export function ChatPaneTop({
  roomId,
  paneHeader,
  isFramed,
  privacyDialog,
  banners,
  isDirect,
  isInCall,
  problem,
  onCloseProblem,
  searchMatches,
  focusEventId,
  onCloseSearch,
  hasPins,
  onShowPins,
  onHeight
}: {
  roomId: string
  paneHeader: ReactElement
  isFramed: boolean
  privacyDialog: ReactElement | null
  banners: BannerItem[]
  isDirect: boolean
  isInCall: boolean
  problem: string | null
  onCloseProblem: () => void
  searchMatches: RoomSearchMatches | null
  focusEventId: string | null
  onCloseSearch: () => void
  hasPins: boolean
  onShowPins?: (() => void) | undefined
  onHeight: (height: number) => void
}): ReactElement {
  const { t } = useI18n()
  const elsewhere = useConversationBanner(roomId)
  const isFloating = !isFramed && !isInCall
  const lower = (
    <>
      {privacyDialog}
      <BannerStack
        key={roomId}
        items={[...banners, ...(elsewhere ? [elsewhere] : [])]}
        previousLabel={t('chat.noticePrevious')}
        nextLabel={t('chat.noticeNext')}
        closeLabel={t('common.close')}
      />
      {isInCall || !isFramed ? null : (
        <PinnedBar roomId={roomId} hasPins={hasPins} onShowAll={onShowPins} />
      )}
      <OngoingCallBanner roomId={roomId} isDirect={isDirect} />
      {problem ? (
        <Alert
          severity="warning"
          role="alert"
          onClose={onCloseProblem}
          data-testid="composer-problem"
        >
          {problem}
        </Alert>
      ) : null}
      <RoomSearchBand
        roomId={roomId}
        matches={searchMatches}
        focusEventId={focusEventId}
        onClose={onCloseSearch}
      />
    </>
  )
  if (isFloating) {
    return (
      <FloatingTop onHeight={onHeight}>
        {paneHeader}
        <FloatingBars>{lower}</FloatingBars>
      </FloatingTop>
    )
  }
  return (
    <>
      {isFramed ? null : paneHeader}
      {lower}
      {isFramed ? paneHeader : null}
    </>
  )
}

export function useAddContact(
  room: Pick<
    ConversationRoom,
    'view' | 'isDirect' | 'peer' | 'peerId' | 'isPeerBlocked'
  >,
  isEmbedded: boolean,
  isAssistantRoom: boolean
): {
  menuAction: ReturnType<typeof useAddContactMenuItem>
  isInMenu: boolean
} {
  const { userId: ownUserId } = useChatApp()
  const { view, peerId } = room
  const isNarrow = useMediaQuery(useTheme().breakpoints.down('md'))
  const isInMenu = isNarrow && !isEmbedded && Boolean(view)
  const menuAction = useAddContactMenuItem({
    isOn:
      isInMenu &&
      offersAddContact({
        isDirect: room.isDirect,
        peerId,
        ownUserId,
        isPeerBlocked: room.isPeerBlocked,
        isEmbedded,
        isAssistantRoom,
        hasView: view !== null
      }),
    userId: peerId ?? '',
    name: contactNameOf(room)
  })
  return { menuAction, isInMenu }
}
