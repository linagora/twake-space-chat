import { type ReactElement, type ReactNode } from 'react'

import { Ai, Assistant, Icon, Magnifier } from '@linagora/twake-icons'
import { Skeleton, useMediaQuery, useTheme } from '@linagora/twake-mui'

import { type RoomInfo } from '@/domain/message'
import { AssistantMark } from '@/ds/AssistantMark/AssistantMark'
import { IconAction } from '@/ds/IconAction/IconAction'
import { ActionPill } from '@/ds/PaneHeader/ActionPill'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { StatusLine } from '@/ds/StatusLine/StatusLine'
import { SidePanel } from '@/ds/icons'

import { BackToList, ListFoldButton } from './BackToList'
import { PersonAvatar } from './PersonAvatar'
import { PinnedChip } from './PinnedChip'
import { RoomHeaderMenu } from './RoomHeaderMenu'
import { CallButton } from './calls/CallEntry'
import { type Translate, useI18n } from './useI18n'
import { useOpenMeetingsToAdmins } from './useOpenMeetingsToAdmins'
import { useBusyText } from './useStatus'
import { type SummarizeAction } from './useSummarize'

/** The button about the user's assistant, or nothing to offer. */
type AssistantAction = { label: string; onClick: (() => void) | null } | null

interface ChatPaneHeaderProps {
  roomId: string
  /** The room as read; undefined until it is, or when the user is not in it. */
  info: RoomInfo | undefined
  /** The name of the room, or a wait: never an empty heading. */
  title: string
  isDirect: boolean
  /** The other person of a direct message. */
  peerId: string | null
  /** The other person's account is deactivated: a ghost avatar. */
  isPeerGone: boolean
  /** Its status and presence, under the name (D54). */
  peerStatus: string | null
  peerPresence: string | null
  /** « Pierre is typing… », null when nobody is. */
  typingLabel: string | null
  /** Inside Twake Space, on the room it framed (D135). */
  isFramed: boolean
  isEmbedded: boolean
  isInCall: boolean
  isListFolded: boolean
  onToggleList: () => void
  /** The direct room of the user's own assistant. */
  isAssistantRoom: boolean
  /** An assistant someone brought in reads along. */
  hasAssistant: boolean
  assistantOffer: 'invite' | 'pending' | null
  onInviteAssistant: () => void
  /**
   * Twake Assistant in the side pane (D933): null where it is not offered.
   * The button of the header, or on a phone an item of the « … ».
   */
  assistantPanel: {
    isOpen: boolean
    onToggle: () => void
    summarize: SummarizeAction | null
  } | null
  isLanding: boolean
  mayPost: boolean
  isInfoOpen: boolean
  onToggleInfo: () => void
  onSearch: () => void
  /** Opens the side pane of the pinned messages. */
  onShowPins?: (() => void) | undefined
  onOpenProfile: (userId: string, source: 'header_menu') => void
  /**
   * On a phone (below `md`, D473): search, the assistant and « Add to
   * contacts » go in the « … » instead of the header. ChatPane decides it, as
   * it also decides where « Add to contacts » shows.
   */
  isInMenu: boolean
  /** On a phone, « Add X to contacts » as an item of the « … » (D586). */
  addContact: { label: string; onClick: () => void } | null
}

/**
 * The header of a room: back to the list, avatar, name, who is typing or the
 * status of the other person, the pinned messages (a pill, below `md` a button
 * of the group) and the actions (assistant, call, search, the « … » menu, the
 * side pane inside Twake Space), outside Twake Space in one rounded group.
 * Outside a call it has no band: the list scrolls under it.
 *
 * How it works: a thin layer over `PaneHeader` of the design system; each
 * slot is decided here from flags ChatPane computed. The slots PaneHeader
 * tests for presence (avatar, badge, subtitle) get `null` or `undefined`, not
 * an element that renders nothing.
 *
 * Used by: ChatPane (above the bars of the room, or under them inside Twake
 * Space).
 */
export function ChatPaneHeader(props: ChatPaneHeaderProps): ReactElement {
  const { t } = useI18n()
  const { roomId, info, isEmbedded, isFramed } = props
  // Once per opened room, so that existing rooms get the rule too
  useOpenMeetingsToAdmins(roomId)
  return (
    <PaneHeader
      level={1}
      focusKey={roomId}
      isTitleHidden={isFramed}
      isFloating={isFramed}
      // A room, outside a call: no band, the list scrolls under it
      isTransparent={floatsOver(props)}
      navigation={<HeaderNavigation {...props} />}
      avatar={
        info && !isEmbedded ? (
          <PersonAvatar
            name={info.name}
            mxcUrl={info.avatarUrl}
            size={32}
            isAssistant={props.isAssistantRoom}
            isGone={props.isPeerGone}
            presenceOf={props.isDirect ? props.peerId : null}
          />
        ) : isEmbedded ? null : (
          // Holds the place of the avatar: the header does not jump when the
          // room comes
          <Skeleton
            variant="circular"
            width={32}
            height={32}
            data-testid="header-skeleton-avatar"
          />
        )
      }
      title={props.title}
      titlePlaceholder={
        props.title === t('common.loading') ? (
          <Skeleton
            variant="text"
            width={140}
            data-testid="header-skeleton-title"
          />
        ) : undefined
      }
      titleBadge={
        props.hasAssistant && !isEmbedded ? (
          <AssistantMark
            label={t('rooms.hasAssistant')}
            size={18}
            data-testid="header-assistant"
          />
        ) : null
      }
      // The avatar, the name and the members open the info of the room
      onTitleClick={isEmbedded ? undefined : props.onToggleInfo}
      titleActionLabel={t('info.show')}
      subtitle={info ? subtitleOf(props, info, t) : undefined}
      actions={<HeaderActions {...props} />}
    />
  )
}

/**
 * « Pierre is typing… » in place of the members, as in the Flutter client; a
 * direct message never counts its two members.
 */
function subtitleOf(
  props: ChatPaneHeaderProps,
  info: RoomInfo,
  t: Translate
): ReactNode {
  if (props.isDirect) return <DirectSubtitle {...props} />
  return (
    props.typingLabel ?? t('info.members', { smart_count: info.memberCount })
  )
}

/**
 * Under the name of a direct message: what is typed, else the status, the
 * meeting the person is in (Twake Calendar) and their presence.
 */
function DirectSubtitle(props: ChatPaneHeaderProps): ReactElement {
  const busy = useBusyText(props.peerId)
  return (
    <StatusLine
      typing={props.typingLabel}
      status={props.peerStatus}
      busy={busy}
      presence={props.peerPresence}
    />
  )
}

/** Back to the list; outside Twake Space only, which has its own. */
function HeaderNavigation(props: ChatPaneHeaderProps): ReactElement | null {
  if (props.isEmbedded) return null
  return (
    <>
      <BackToList />
      {/* Only a call folds the list; the button brings it back */}
      {props.isInCall && (
        <ListFoldButton
          isFolded={props.isListFolded}
          onToggle={props.onToggleList}
        />
      )}
    </>
  )
}

function HeaderActions(props: ChatPaneHeaderProps): ReactElement {
  const { t } = useI18n()
  const { roomId, isEmbedded, isInMenu } = props
  const assistant = assistantActionOf(props, t)
  const isNarrow = useMediaQuery(useTheme().breakpoints.down('md'))
  // Outside the room of a call and of the frame: its pins are one line of
  // the header, as a pill, or a button of the group below `md`
  const pins = <HeaderPins {...props} isButton={isNarrow} />
  const actions = (
    <>
      {isNarrow ? pins : null}
      {/* Invited by choice, after a warning (D128, D553): the sparkle of
          the mockup */}
      <AssistantHeaderAction action={isInMenu ? null : assistant} />
      <AssistantPanelAction panel={isInMenu ? null : props.assistantPanel} />
      {/* The assistant and a space take no call. Outside the frame every
          other room starts it here, left of the search (D315) */}
      {props.isAssistantRoom || props.isLanding ? null : (
        <CallButton
          roomId={roomId}
          isDirect={props.isDirect}
          isButtonHidden={isEmbedded}
          mayStart={props.mayPost}
        />
      )}
      {isEmbedded || isInMenu ? null : (
        <IconAction
          label={t('info.search')}
          data-testid="header-search"
          onClick={props.onSearch}
        >
          <Icon icon={Magnifier} />
        </IconAction>
      )}
      <RoomMenu {...props} assistant={assistant} />
      <InfoToggle {...props} />
    </>
  )
  if (props.isFramed) return actions
  return (
    <>
      {isNarrow ? null : pins}
      <ActionPill>{actions}</ActionPill>
    </>
  )
}

/** A room outside the frame and a call: its header floats over the list. */
const floatsOver = (
  props: Pick<ChatPaneHeaderProps, 'isFramed' | 'isInCall'>
): boolean => !props.isFramed && !props.isInCall

/** The pinned messages: nothing in the frame of Twake Space or in a call. */
function HeaderPins(
  props: ChatPaneHeaderProps & { isButton: boolean }
): ReactElement | null {
  if (props.isFramed || props.isInCall) return null
  return (
    <PinnedChip
      roomId={props.roomId}
      isButton={props.isButton}
      onShowPins={props.onShowPins}
    />
  )
}

/** Ask for the assistant, or the request waiting for the others' yes. */
function assistantActionOf(
  props: ChatPaneHeaderProps,
  t: Translate
): AssistantAction {
  if (props.assistantOffer === 'invite')
    return {
      label: t('chat.inviteAssistant'),
      onClick: props.onInviteAssistant
    }
  if (props.assistantOffer === 'pending')
    return { label: t('chat.assistantConsent.pending'), onClick: null }
  return null
}

function AssistantHeaderAction({
  action
}: {
  action: AssistantAction
}): ReactElement | null {
  if (!action) return null
  return (
    <IconAction
      label={action.label}
      disabled={!action.onClick}
      data-testid={
        action.onClick ? 'header-invite-assistant' : 'header-assistant-pending'
      }
      onClick={action.onClick ?? undefined}
    >
      <Icon icon={Assistant} />
    </IconAction>
  )
}

/**
 * Twake Assistant in the side pane. Not the sparkle of the invitation above:
 * its own icon, pressed while the pane is open.
 */
function AssistantPanelAction({
  panel
}: {
  panel: ChatPaneHeaderProps['assistantPanel']
}): ReactElement | null {
  const { t } = useI18n()
  if (!panel) return null
  return (
    <IconAction
      label={t('assistantPanel.title')}
      data-testid="header-assistant-panel"
      aria-pressed={panel.isOpen}
      onClick={panel.onToggle}
    >
      <Icon icon={Ai} />
    </IconAction>
  )
}

/** The « … » menu of the room or of the person. */
function RoomMenu(
  props: ChatPaneHeaderProps & { assistant: AssistantAction }
): ReactElement | null {
  const { t } = useI18n()
  const { info, isInfoOpen, onToggleInfo, onOpenProfile } = props
  if (props.isEmbedded || !info) return null
  return (
    <RoomHeaderMenu
      roomId={props.roomId}
      isDirect={props.isDirect}
      peerId={props.peerId}
      name={info.name}
      notificationLevel={info.notificationLevel}
      {...(props.isInMenu
        ? {
            onSearch: props.onSearch,
            assistant: props.assistant,
            assistantPanel: props.assistantPanel && {
              label: t('assistantPanel.title'),
              onClick: props.assistantPanel.onToggle
            }
          }
        : {})}
      summarize={props.assistantPanel?.summarize ?? null}
      addContact={props.addContact}
      onOpenInfo={() => {
        if (!isInfoOpen) onToggleInfo()
      }}
      onOpenProfile={userId => {
        onOpenProfile(userId, 'header_menu')
      }}
    />
  )
}

/** Inside Twake Space the header has no title to press: a button opens the side pane. */
function InfoToggle(props: ChatPaneHeaderProps): ReactElement | null {
  const { t } = useI18n()
  if (!props.isEmbedded) return null
  return (
    <IconAction
      label={props.isInfoOpen ? t('info.hide') : t('info.show')}
      data-testid="info-toggle"
      aria-pressed={props.isInfoOpen}
      onClick={props.onToggleInfo}
      // As the same button of the Feed of Twake Space
      color="inherit"
    >
      <Icon icon={SidePanel} size={20} />
    </IconAction>
  )
}
