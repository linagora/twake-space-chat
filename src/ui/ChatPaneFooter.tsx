import { useQuery, useQueryClient } from '@tanstack/react-query'
import { type ReactElement, useState } from 'react'
import { useLocation } from 'react-router'

import { Button, Typography } from '@linagora/twake-mui'

import { type Footer } from '@/domain/conversationParts'
import { offersScribe } from '@/domain/room'
import { Composer, type ComposerProps } from '@/ds/Composer/Composer'
import {
  FloatingComposer,
  OverTimeline,
  useIsFloating
} from '@/ds/Composer/FloatingComposer'
import { LiveStatus } from '@/ds/LiveStatus/LiveStatus'
import { Stack } from '@/ds/Stack/Stack'

import { AddMembersDialog } from './AddMembersDialog'
import { useBroadcastActions } from './BroadcastActions'
import { ConversationComposer } from './ConversationComposer'
import { UnavailableNotice, UnblockBar } from './DirectBanners'
import { RoomReplaced } from './RoomReplaced'
import { useChatApp } from './chatAppContext'
import { composerFormatting } from './composerFormatting'
import { chatKeys, ownProfileQuery } from './queries'
import { useOpenScheduled } from './scheduledRoute'
import { useForgetTakeOver, useIsReadOnly, useTakeOver } from './takeOver'
import { useComposerStyle } from './useComposerStyle'
import { type ConversationRoom } from './useConversationRoom'
import { useI18n } from './useI18n'
import { type RoomComposer } from './useRoomComposer'

type FooterRoom = Pick<
  ConversationRoom,
  'view' | 'listedRoom' | 'isBroadcast' | 'messages'
>

export function ChatPaneFooter({
  isHidden,
  addFollowers,
  footer,
  ...bar
}: {
  isHidden: boolean
  addFollowers: ReactElement | null
  footer: Footer | null
} & FooterBarProps): ReactElement | null {
  const isFloating = useIsFloating(useComposerStyle())
  useForgetTakeOver(bar.roomId)
  if (isHidden) return null
  return (
    <>
      {addFollowers}
      <OverTimeline isOver={isFloating}>
        {bar.composer.uploads.progress}
      </OverTimeline>
      <LiveStatus text={bar.composer.typingLabel ?? ''} />
      <FooterBar footer={footer} {...bar} />
    </>
  )
}

interface FooterBarProps {
  roomId: string
  room: FooterRoom
  composer: RoomComposer
  report: (problem: string | null) => void
}

function FooterBar({
  footer,
  ...props
}: FooterBarProps & { footer: Footer | null }): ReactElement | null {
  const { roomId, room } = props
  switch (footer?.kind) {
    case 'gone':
      return <UnavailableNotice />
    case 'blocked':
      return <UnblockBar userId={footer.userId} name={nameOf(room)} />
    case 'recorder':
      return props.composer.voice.recorder
    case 'composer':
      return <ComposerOrReadOnly key={roomId} {...props} />
    case 'replaced':
      return <RoomReplaced roomId={roomId} replacedBy={footer.replacedBy} />
    case 'cannot-post':
    case 'waiting':
      return <DisabledFooter kind={footer.kind} {...props} />
    default:
      return null
  }
}

function nameOf({ view }: FooterRoom): string {
  return view?.info.name ?? ''
}

function DisabledFooter({
  kind,
  roomId,
  room
}: FooterBarProps & { kind: 'cannot-post' | 'waiting' }): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  if (kind === 'cannot-post') {
    return (
      <DisabledComposer
        testId="cannot-post"
        placeholder={t(
          room.isBroadcast ? 'chat.cannotPost' : 'chat.cannotPostAlone'
        )}
      />
    )
  }
  return (
    <DisabledComposer
      placeholder={t('chat.composer')}
      formatting={composerFormatting(t, app, roomId)}
    />
  )
}

function DisabledComposer({
  placeholder,
  testId,
  formatting
}: {
  placeholder: string
  testId?: string
  formatting?: ComposerProps['formatting']
}): ReactElement {
  const { t } = useI18n()
  const composerStyle = useComposerStyle()
  return (
    <Stack data-testid={testId}>
      <Composer
        disabled
        layout={composerStyle}
        placeholder={placeholder}
        formatting={formatting}
        attachLabel={t('chat.attach')}
        sendLabel={t('common.send')}
        onSend={() => undefined}
      />
    </Stack>
  )
}

function ComposerOrReadOnly(props: FooterBarProps): ReactElement {
  const { t } = useI18n()
  const { app, accountKey, userId } = useChatApp()
  const isReadOnly = useIsReadOnly(props.roomId)
  const takeOver = useTakeOver(props.roomId)
  const profile = useQuery(ownProfileQuery(app, accountKey)).data
  if (!isReadOnly) return <RoomComposerField {...props} />
  return (
    <Stack
      direction="row"
      align="center"
      gap={2}
      paddingX={3}
      paddingY={2}
      data-testid="supervised-bar"
    >
      <Typography variant="body2" color="text.secondary">
        {t('chat.readingAs', { name: profile?.name ?? userId })}
      </Typography>
      <Button
        size="small"
        variant="contained"
        data-testid="supervised-take-over"
        onClick={() => {
          app.tracking.trackUiAction({
            name: 'bot_taken_over',
            roomId: props.roomId,
            input: 'pointer'
          })
          takeOver()
        }}
      >
        {t('chat.takeOver')}
      </Button>
    </Stack>
  )
}

function RoomComposerField({
  roomId,
  room,
  composer,
  report
}: FooterBarProps): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const isToCompose =
    (useLocation().state as { compose?: boolean } | null)?.compose === true
  const { listedRoom } = room
  const openScheduled = useOpenScheduled()
  const isFloating = useIsFloating(useComposerStyle())
  return (
    <FloatingComposer isFloating={isFloating}>
      <ConversationComposer
        plain={isFloating}
        roomId={roomId}
        placeholder={t('chat.composer')}
        messageActions={composer.messageActions}
        uploads={composer.uploads}
        botCommands={composer.botCommands}
        messages={room.messages}
        report={report}
        hasScribe={listedRoom !== undefined && offersScribe(listedRoom)}
        canSendSilently
        canSchedule
        isEncrypted={listedRoom?.isEncrypted === true}
        onOpenScheduled={openScheduled}
        focusKey={roomId}
        // eslint-disable-next-line jsx-a11y-x/no-autofocus -- asked for: the user picked this room in Spotchat to write in it (D509)
        autoFocus={isToCompose}
        onTextChange={text => {
          app.messages.notifyTyping(roomId, text.trim() !== '')
        }}
        voice={composer.voice.button}
        poll={composer.poll.action}
        meeting={composer.meeting.action}
        associateMeeting={
          composer.associate.openAt
            ? {
                label: t('meeting.associate'),
                onClick: composer.associate.openAt
              }
            : undefined
        }
        task={
          composer.messageActions.onNewTask
            ? {
                label: t('chat.assistantTask'),
                onClick: composer.messageActions.onNewTask
              }
            : undefined
        }
        taskWithAssistant={
          composer.messageActions.askTask
            ? {
                label: t('chat.assistantTaskWith'),
                onClick: composer.messageActions.askTask
              }
            : undefined
        }
      />
    </FloatingComposer>
  )
}

export function useBroadcastFollowers(
  roomId: string,
  room: Pick<
    ConversationRoom,
    'listedRoom' | 'members' | 'permissions' | 'isBroadcast'
  >
): { actions: ReactElement | undefined; dialog: ReactElement | null } {
  const { accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const [isAdding, setIsAdding] = useState(false)
  const actions = useBroadcastActions({
    roomId,
    canInvite: room.permissions?.canInvite === true,
    onInvite: () => {
      setIsAdding(true)
    }
  })
  return {
    actions,
    dialog: isAdding ? (
      <AddMembersDialog
        roomId={roomId}
        spaceId={room.listedRoom?.parentSpaceIds[0]}
        isBroadcast={room.isBroadcast}
        canSetLevels={room.permissions?.canSetLevels}
        ownPowerLevel={room.permissions?.ownPowerLevel}
        memberIds={new Set(room.members.map(member => member.userId))}
        onClose={() => {
          setIsAdding(false)
        }}
        onInvited={() => {
          void queryClient.invalidateQueries({
            queryKey: chatKeys.members(accountKey, roomId)
          })
        }}
      />
    ) : null
  }
}
