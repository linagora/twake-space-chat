import { type ReactElement } from 'react'

import { Alert, useMediaQuery, useTheme } from '@linagora/twake-mui'

import { offersAddContact } from '@/domain/conversationView'
import { type BannerItem, BannerStack } from '@/ds/BannerStack/BannerStack'

import { useAddContactBanner } from './DirectBanners'
import { useConversationBanner } from './FormerConversations'
import { PinnedBar } from './PinnedBar'
import { RoomSearchBand } from './RoomSearchBand'
import { OngoingCallBanner } from './calls/CallEntry'
import { useChatApp } from './chatAppContext'
import { type RoomSearchMatches } from './roomSearchMatches'
import { type ConversationRoom } from './useConversationRoom'
import { useI18n } from './useI18n'

/**
 * Above the conversation, under its header: the bar of notices (D356), the
 * pinned messages (left out while the user is in the room's call), the
 * ongoing call, an unread thread, a problem, the search
 * of the room. In an old group of two, the notice that the conversation goes
 * on in the direct message (PR #1379). Inside Twake Space the header goes under them all: no band
 * above the conversation, its side pane button floats over it (D135).
 *
 * Used by: ChatPane (`above` of its CallLayout).
 */
export function ChatPaneTop({
  roomId,
  paneHeader,
  isFramed,
  privacyDialog,
  banners,
  addContact,
  isDirect,
  isInCall,
  problem,
  onCloseProblem,
  searchMatches,
  focusEventId,
  onCloseSearch,
  onShowPins
}: {
  roomId: string
  paneHeader: ReactElement
  /** Inside Twake Space, on the room it framed (D135). */
  isFramed: boolean
  /** The warning before the assistant is asked for, open. */
  privacyDialog: ReactElement | null
  /** The notices of the assistant's consent. */
  banners: BannerItem[]
  addContact: Pick<ReturnType<typeof useAddContactBanner>, 'item'>
  isDirect: boolean
  /** In the room's call: the pinned band is left out (Clément, 2026-11-25). */
  isInCall: boolean
  problem: string | null
  onCloseProblem: () => void
  searchMatches: RoomSearchMatches | null
  focusEventId: string | null
  onCloseSearch: () => void
  onShowPins?: (() => void) | undefined
}): ReactElement {
  const { t } = useI18n()
  const elsewhere = useConversationBanner(roomId)
  return (
    <>
      {isFramed ? null : paneHeader}
      {privacyDialog}
      <BannerStack
        key={roomId}
        items={[
          ...banners,
          ...(addContact.item ? [addContact.item] : []),
          ...(elsewhere ? [elsewhere] : [])
        ]}
        previousLabel={t('chat.noticePrevious')}
        nextLabel={t('chat.noticeNext')}
        closeLabel={t('common.close')}
      />
      {isInCall ? null : <PinnedBar roomId={roomId} onShowAll={onShowPins} />}
      <OngoingCallBanner roomId={roomId} isDirect={isDirect} />
      {/* A banner at the top, as the others: never between the
          conversation and the composer */}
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
      {/* Inside Twake Space no band above the conversation: the side pane
          button floats over it, under the bars (D135) */}
      {isFramed ? paneHeader : null}
    </>
  )
}

/**
 * « Add X to contacts » in a direct message: a banner under the header, or
 * on a phone an item of its « … » (D586), and whether the header puts its
 * actions in that « … ».
 *
 * How it works: on a phone the name keeps the header: search, the assistant
 * and « Add to contacts » go in its « … » (D473, D586); `offersAddContact`
 * (domain) says whether the room offers it at all.
 *
 * Used by: ChatPane (the header and the bar of notices).
 */
export function useAddContact(
  room: Pick<
    ConversationRoom,
    'view' | 'isDirect' | 'peer' | 'peerId' | 'isPeerBlocked'
  >,
  isEmbedded: boolean,
  isAssistantRoom: boolean
): ReturnType<typeof useAddContactBanner> & { isInMenu: boolean } {
  const { userId: ownUserId } = useChatApp()
  const { view, peerId } = room
  const isNarrow = useMediaQuery(useTheme().breakpoints.down('md'))
  // A pending view (undefined) has no « … » menu yet: keep the header actions
  const isInMenu = isNarrow && !isEmbedded && Boolean(view)
  const banner = useAddContactBanner({
    isOn: offersAddContact({
      isDirect: room.isDirect,
      peerId,
      ownUserId,
      isPeerBlocked: room.isPeerBlocked,
      isEmbedded,
      isAssistantRoom,
      hasView: view !== null
    }),
    isInMenu,
    userId: peerId ?? '',
    name: contactNameOf(room)
  })
  return { ...banner, isInMenu }
}

/** The person's own name, never the name a direct room may carry. */
function contactNameOf({
  peer,
  view
}: Pick<ConversationRoom, 'peer' | 'view'>): string {
  return peer?.matrixName ?? peer?.name ?? view?.info.name ?? ''
}
