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

/**
 * Above the conversation, under its header: the bar of notices (D356), the
 * ongoing call, an unread thread, a problem, the search
 * of the room. In an old group of two, the notice that the conversation goes
 * on in the direct message (PR #1379). Inside Twake Space the header goes under them all: no band
 * above the conversation, its side pane button floats over it (D135).
 * In a room, outside a call, all of it floats over the top of the list
 * (not framed, not in a call, feedback of 2026-12-09): the list scrolls under it,
 * `onHeight` tells how tall it is. The pinned messages are a pill of the
 * header then (PinnedChip); under it only inside Twake Space, where the
 * header is unchanged, and never in the room's call.
 *
 * Used by: ChatPane (`above` of its CallLayout).
 */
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
  /** Inside Twake Space, on the room it framed (D135). */
  isFramed: boolean
  /** The warning before the assistant is asked for, open. */
  privacyDialog: ReactElement | null
  /** The notices of the assistant's consent. */
  banners: BannerItem[]
  isDirect: boolean
  /** In the room's call: the pinned band is left out (Clément, 2026-11-25). */
  isInCall: boolean
  problem: string | null
  onCloseProblem: () => void
  searchMatches: RoomSearchMatches | null
  focusEventId: string | null
  onCloseSearch: () => void
  /** The room has pins: the banner holds its place while they are fetched. */
  hasPins: boolean
  onShowPins?: (() => void) | undefined
  /** The height of what floats. */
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
      {/* Inside Twake Space no band above the conversation: the side pane
          button floats over it, under the bars (D135) */}
      {isFramed ? paneHeader : null}
    </>
  )
}

/**
 * Whether the header puts its actions in its « … », and on a phone the item
 * « Add to contacts » of a direct message (D586).
 *
 * How it works: on a phone the name keeps the header: search, the assistant
 * and « Add to contacts » go in its « … » (D473, D586); `offersAddContact`
 * (domain) says whether the room offers it at all. A larger screen has the
 * row of the Contact info instead, so the address book is not read.
 *
 * Used by: ChatPane (the header).
 */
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
  // A pending view (undefined) has no « … » menu yet: keep the header actions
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
