import { useQuery, useQueryClient } from '@tanstack/react-query'

import { Article, Bell, CheckCircle, Icon, Sound } from '@linagora/twake-icons'

import { type ThreadPref } from '@/domain/threadFollow'
import { type MessageToolbarMenuItem } from '@/ds/MessageToolbar/MessageToolbar'
import { Forward, VolumeOff } from '@/ds/icons'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'
import { useAssistantPanelOffer } from './useAssistantPanelOffer'
import { useI18n } from './useI18n'

/**
 * The state and the items of the « ... » menu of a thread window: go to the
 * original message, resolve, follow and mute. Reads the resolution and the
 * follow state with TanStack Query and writes them back at once after a save.
 *
 * Used by: ThreadPanel.
 */
export function useThreadMenu({
  roomId,
  threadId,
  closeMenu,
  onProblem,
  onOpenRoom,
  onSummarise
}: {
  roomId: string
  threadId: string
  closeMenu: () => void
  onProblem: (problem: string) => void
  onOpenRoom: () => void
  /** Opens Twake Assistant on this thread, in the side pane of the room. */
  onSummarise: () => void
}): { isResolved: boolean; menuItems: MessageToolbarMenuItem[] } {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const offersAssistant = useAssistantPanelOffer(roomId)
  const queryClient = useQueryClient()
  const resolutionKey = chatKeys.threadResolution(accountKey, roomId, threadId)
  const { data: resolution } = useQuery({
    queryKey: resolutionKey,
    queryFn: () => app.threads.fetchThreadResolution(roomId, threadId)
  })
  const isResolved = resolution?.isResolved ?? false
  const followKey = chatKeys.threadFollow(accountKey, roomId, threadId)
  const { data: follow } = useQuery({
    queryKey: followKey,
    queryFn: () => app.threads.fetchThreadFollow(roomId, threadId)
  })
  const choose = (pref: ThreadPref): void => {
    closeMenu()
    void (async () => {
      const result = await app.threads.saveThreadPref(
        roomId,
        threadId,
        pref,
        'pointer'
      )
      if (!result.ok) {
        onProblem(t('chat.threadFollowFailed'))
        return
      }
      // The sync brings the state back; show it at once
      queryClient.setQueryData(followKey, {
        isFollowing: pref !== 'unfollow',
        isMuted: pref === 'mute'
      })
      // The threads of the room and the activity view read the same choice
      void queryClient.invalidateQueries({
        queryKey: chatKeys.threads(accountKey, roomId)
      })
      void queryClient.invalidateQueries({
        queryKey: chatKeys.activity(accountKey)
      })
    })()
  }
  const toggleResolved = (): void => {
    void (async () => {
      const result = await app.threads.saveThreadResolved(
        roomId,
        threadId,
        !isResolved,
        'pointer'
      )
      if (!result.ok) {
        onProblem(t('chat.threadResolveFailed'))
        return
      }
      // The sync brings the state back; show it at once
      queryClient.setQueryData(resolutionKey, {
        ...resolution,
        isResolved: !isResolved
      })
    })()
  }
  // As the menu of a message
  const menuItems: MessageToolbarMenuItem[] = [
    {
      label: t('chat.goToOriginalMessage'),
      icon: <Icon icon={Forward} size={16} />,
      onClick: onOpenRoom,
      'data-testid': 'thread-go-to-message'
    },
    ...(resolution?.canChange
      ? [
          {
            label: isResolved
              ? t('chat.reopenThread')
              : t('chat.markThreadResolved'),
            icon: <Icon icon={CheckCircle} size={16} />,
            onClick: toggleResolved,
            'data-testid': 'thread-resolve'
          }
        ]
      : []),
    ...followItems(follow, choose, t),
    ...(offersAssistant
      ? [
          {
            label: t('assistantPanel.summariseThread'),
            icon: <Icon icon={Article} size={16} />,
            onClick: () => {
              closeMenu()
              app.tracking.trackUiAction({
                name: 'assistant_panel_toggled',
                roomId,
                scope: 'thread',
                isOpen: true,
                input: 'pointer'
              })
              onSummarise()
            },
            'data-testid': 'thread-summarise'
          }
        ]
      : [])
  ]
  return { isResolved, menuItems }
}

interface Follow {
  isFollowing: boolean
  isMuted: boolean
}

/** Follow, unfollow and mute entries: only once the follow state is known. */
function followItems(
  follow: Follow | undefined,
  choose: (pref: ThreadPref) => void,
  t: ReturnType<typeof useI18n>['t']
): MessageToolbarMenuItem[] {
  return [
    ...(follow
      ? [
          {
            label: follow.isFollowing
              ? t('chat.unfollowThread')
              : t('chat.followThread'),
            icon: <Icon icon={Bell} size={16} />,
            onClick: () => {
              choose(follow.isFollowing ? 'unfollow' : 'follow')
            },
            'data-testid': 'thread-follow'
          }
        ]
      : []),
    ...(follow?.isFollowing
      ? [
          {
            label: follow.isMuted
              ? t('chat.unmuteThread')
              : t('chat.muteThread'),
            icon: <Icon icon={follow.isMuted ? Sound : VolumeOff} size={16} />,
            onClick: () => {
              choose(follow.isMuted ? 'follow' : 'mute')
            },
            'data-testid': 'thread-mute'
          }
        ]
      : [])
  ]
}
