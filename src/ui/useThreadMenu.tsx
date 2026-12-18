import { useQuery, useQueryClient } from '@tanstack/react-query'

import { Article, Bell, CheckCircle, Icon, Sound } from '@linagora/twake-icons'

import { type ThreadPref } from '@/domain/threadFollow'
import { type MessageToolbarMenuItem } from '@/ds/MessageToolbar/MessageToolbar'
import { Forward, VolumeOff } from '@/ds/icons'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'
import { useAssistantPanelOffer } from './useAssistantPanelOffer'
import { useI18n } from './useI18n'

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
      queryClient.setQueryData(followKey, {
        isFollowing: pref !== 'unfollow',
        isMuted: pref === 'mute'
      })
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
      queryClient.setQueryData(resolutionKey, {
        ...resolution,
        isResolved: !isResolved
      })
    })()
  }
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
