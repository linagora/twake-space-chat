import { type ReactElement } from 'react'

import { Icon, Magnifier } from '@linagora/twake-icons'
import { Skeleton, useMediaQuery, useTheme } from '@linagora/twake-mui'

import { type RoomInfo } from '@/domain/message'
import { AssistantIcon } from '@/ds/AssistantIcon/AssistantIcon'
import { AssistantMark } from '@/ds/AssistantMark/AssistantMark'
import { IconAction } from '@/ds/IconAction/IconAction'
import { ActionPill } from '@/ds/PaneHeader/ActionPill'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { SidePanel } from '@/ds/icons'

import { AssistantPanelAction } from './AssistantPanelAction'
import { BackToList, ListFoldButton } from './BackToList'
import { PersonAvatar } from './PersonAvatar'
import { PinnedChip } from './PinnedChip'
import { RoomHeaderMenu } from './RoomHeaderMenu'
import { CallButton } from './calls/CallEntry'
import { subtitleOf } from './headerSubtitle'
import { type AssistantPanel } from './useAssistantPanelOffer'
import { type Translate, useI18n } from './useI18n'
import { useOpenMeetingsToAdmins } from './useOpenMeetingsToAdmins'
import { useReadByBotOwner } from './useReadByBotOwner'

type AssistantAction = { label: string; onClick: (() => void) | null } | null

interface ChatPaneHeaderProps {
  roomId: string
  info: RoomInfo | undefined
  title: string
  isDirect: boolean
  peerId: string | null
  isPeerGone: boolean
  peerStatus: string | null
  peerPresence: string | null
  typingLabel: string | null
  isFramed: boolean
  isEmbedded: boolean
  isInCall: boolean
  isListFolded: boolean
  onToggleList: () => void
  intentActions?: ReactElement | undefined
  isAssistantRoom: boolean
  hasAssistant: boolean
  assistantOffer: 'invite' | 'pending' | null
  onInviteAssistant: () => void
  assistantPanel: AssistantPanel | null
  isLanding: boolean
  mayPost: boolean
  isInfoOpen: boolean
  onToggleInfo: () => void
  onSearch: () => void
  onShowPins?: (() => void) | undefined
  onOpenProfile: (userId: string, source: 'header_menu') => void
  isInMenu: boolean
  addContact: { label: string; onClick: () => void } | null
}

export function ChatPaneHeader(props: ChatPaneHeaderProps): ReactElement {
  const { t } = useI18n()
  const { roomId, info, isEmbedded, isFramed } = props
  useOpenMeetingsToAdmins(roomId)
  const isReadByBotOwner = useReadByBotOwner(roomId)
  return (
    <PaneHeader
      level={1}
      focusKey={roomId}
      isTitleHidden={isFramed}
      isFloating={isFramed}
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
      onTitleClick={isEmbedded ? undefined : props.onToggleInfo}
      titleActionLabel={t('info.show')}
      subtitle={
        info ? subtitleOf({ ...props, isReadByBotOwner }, info, t) : undefined
      }
      actions={
        <>
          <HeaderActions {...props} />
          {props.intentActions}
        </>
      }
    />
  )
}

function HeaderNavigation(props: ChatPaneHeaderProps): ReactElement | null {
  if (props.isEmbedded || props.intentActions) return null
  return (
    <>
      <BackToList />
      {props.isInCall && (
        <ListFoldButton
          isFolded={props.isListFolded}
          onToggle={props.onToggleList}
        />
      )}
    </>
  )
}

const putsSearchInMenu = (props: ChatPaneHeaderProps): boolean =>
  props.isInMenu && !props.intentActions

function HeaderActions(props: ChatPaneHeaderProps): ReactElement {
  const { t } = useI18n()
  const { roomId, isEmbedded, isInMenu } = props
  const searchInMenu = putsSearchInMenu(props)
  const assistant = assistantActionOf(props, t)
  const isNarrow = useMediaQuery(useTheme().breakpoints.down('md'))
  const pins = <HeaderPins {...props} isButton={isNarrow} />
  const actions = (
    <>
      {isNarrow ? pins : null}
      <AssistantHeaderAction action={isInMenu ? null : assistant} />
      <AssistantPanelAction panel={isInMenu ? null : props.assistantPanel} />
      {props.isAssistantRoom || props.isLanding ? null : (
        <CallButton
          roomId={roomId}
          isDirect={props.isDirect}
          isButtonHidden={isEmbedded}
          mayStart={props.mayPost}
        />
      )}
      {isEmbedded || searchInMenu ? null : (
        <IconAction
          label={t('info.search')}
          data-testid="header-search"
          onClick={props.onSearch}
        >
          <Icon icon={Magnifier} />
        </IconAction>
      )}
      <RoomMenu {...props} assistant={assistant} searchInMenu={searchInMenu} />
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

const floatsOver = (
  props: Pick<ChatPaneHeaderProps, 'isFramed' | 'isInCall'>
): boolean => !props.isFramed && !props.isInCall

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
      <AssistantIcon />
    </IconAction>
  )
}

function RoomMenu(
  props: ChatPaneHeaderProps & {
    assistant: AssistantAction
    searchInMenu: boolean
  }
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
      {...(props.searchInMenu ? { onSearch: props.onSearch } : {})}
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

function InfoToggle(props: ChatPaneHeaderProps): ReactElement | null {
  const { t } = useI18n()
  if (!props.isEmbedded) return null
  return (
    <IconAction
      label={props.isInfoOpen ? t('info.hide') : t('info.show')}
      data-testid="info-toggle"
      aria-pressed={props.isInfoOpen}
      onClick={props.onToggleInfo}
      color="inherit"
    >
      <Icon icon={SidePanel} size={20} />
    </IconAction>
  )
}
