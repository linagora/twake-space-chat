import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useDeferredValue, useState, type ReactElement } from 'react'
import { useMatch, useNavigate } from 'react-router'

import { Icon, Pen } from '@linagora/twake-icons'
import { Alert, Button, List, Typography } from '@linagora/twake-mui'

import { type PublicPage } from '@/domain/roomManagement'
import { FollowRow } from '@/ds/FollowRow/FollowRow'
import { IconAction } from '@/ds/IconAction/IconAction'
import { RoomRow } from '@/ds/RoomRow/RoomRow'
import { SearchField } from '@/ds/SearchField/SearchField'
import { SectionTitle } from '@/ds/SectionTitle/SectionTitle'
import { Stack } from '@/ds/Stack/Stack'

import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { createPath } from './createPath'
import { describeError } from './describeError'
import { chatKeys, roomListQuery } from './queries'
import { roomLabel } from './rankRooms'
import { useI18n } from './useI18n'

/** The room is a Broadcast (D90): it lives in the Broadcasts of the rail. */
export function useIsPage(roomId: string | null): boolean {
  const { app, accountKey } = useChatApp()
  const { data: entries } = useQuery(roomListQuery(app, accountKey))
  return (
    roomId !== null &&
    (entries ?? []).some(
      entry => entry.room.id === roomId && entry.room.isPage === true
    )
  )
}

/**
 * The Broadcasts of the rail (DECISION.md D90), apart from the discussions:
 * the ones the user follows, then the ones of the directory to follow.
 */
export function BroadcastList(): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const match = useMatch('/rooms/:roomId')
  const selectedId = match?.params.roomId
    ? decodeURIComponent(match.params.roomId)
    : null
  const [filter, setFilter] = useState('')
  const term = useDeferredValue(filter.trim())
  // Asked to follow, waiting for an administrator: no second request
  const [asked, setAsked] = useState<ReadonlySet<string>>(new Set())
  const { data: entries = [] } = useQuery(roomListQuery(app, accountKey))
  const followed = entries.filter(
    entry =>
      entry.room.isPage === true &&
      roomLabel(entry).toLowerCase().includes(term.toLowerCase())
  )
  const followedIds = new Set(followed.map(entry => entry.room.id))
  const { data: directory = [] } = useQuery({
    queryKey: ['publicPages', accountKey, term],
    queryFn: () => app.pages.fetchPublicPages(term)
  })
  const toFollow = directory.filter(page => !followedIds.has(page.roomId))
  const follow = useMutation({
    mutationFn: async (page: PublicPage) => {
      const result = await app.pages.followPage(page, 'pointer')
      if (!result.ok) throw new Error(result.error)
      return page
    },
    onSuccess: page => {
      if (page.access === 'approval') {
        setAsked(previous => new Set([...previous, page.roomId]))
        return
      }
      void queryClient.invalidateQueries({
        queryKey: chatKeys.rooms(accountKey)
      })
      void navigate(`/rooms/${encodeURIComponent(page.roomId)}`)
    }
  })

  return (
    <Stack grow data-testid="broadcast-list">
      <Stack direction="row" align="center" gap={1} paddingX={2} paddingY={1.5}>
        <Stack grow>
          <Typography variant="h4" component="h1" noWrap>
            {t('frame.broadcasts')}
          </Typography>
        </Stack>
        <IconAction
          size="small"
          label={t('create.new.page')}
          data-testid="create-page"
          onClick={() => {
            void navigate(createPath('page', '/'))
          }}
        >
          <Icon icon={Pen} size={16} />
        </IconAction>
      </Stack>
      <Stack paddingX={2} paddingY={0.5}>
        <SearchField
          size="small"
          placeholder={t('broadcasts.search')}
          value={filter}
          onChange={event => {
            setFilter(event.target.value)
          }}
          onClear={() => {
            setFilter('')
          }}
        />
      </Stack>
      {follow.isError ? (
        <Alert severity="error" role="alert" data-testid="follow-error">
          {t('broadcasts.followFailed', {
            reason: describeError(t, follow.error.message)
          })}
        </Alert>
      ) : null}
      <Stack grow scroll>
        <SectionTitle>{t('broadcasts.following')}</SectionTitle>
        {followed.length === 0 ? (
          <Stack paddingX={2} paddingY={1}>
            <Typography variant="body2" color="text.secondary">
              {t('broadcasts.noneFollowed')}
            </Typography>
          </Stack>
        ) : (
          <List dense data-testid="followed-pages">
            {followed.map(entry => (
              <RoomRow
                key={entry.room.id}
                data-testid="page-row"
                name={roomLabel(entry)}
                avatar={
                  <PersonAvatar
                    name={roomLabel(entry)}
                    mxcUrl={entry.room.avatarUrl ?? null}
                    size={32}
                  />
                }
                kind="broadcast"
                unreadCount={entry.unread.unreadCount}
                hasMention={entry.unread.mentionCount > 0}
                unreadLabel={t('rooms.unread', {
                  smart_count: entry.unread.unreadCount
                })}
                isSelected={entry.room.id === selectedId}
                onOpen={() => {
                  void navigate(`/rooms/${encodeURIComponent(entry.room.id)}`)
                }}
              />
            ))}
          </List>
        )}
        {toFollow.length > 0 ? (
          <>
            <SectionTitle>{t('broadcasts.discover')}</SectionTitle>
            <List dense data-testid="pages-to-follow">
              {toFollow.map(page => (
                <FollowRow
                  key={page.roomId}
                  data-testid="page-to-follow"
                  avatar={
                    <PersonAvatar
                      name={page.name}
                      mxcUrl={page.avatarUrl}
                      size={32}
                    />
                  }
                  name={page.name}
                  detail={t('broadcasts.followers', {
                    smart_count: page.memberCount
                  })}
                  action={
                    <Button
                      size="small"
                      variant="contained"
                      data-testid="follow-page"
                      disabled={follow.isPending || asked.has(page.roomId)}
                      onClick={() => {
                        follow.mutate(page)
                      }}
                    >
                      {asked.has(page.roomId)
                        ? t('broadcasts.asked')
                        : page.access === 'approval'
                          ? t('broadcasts.ask')
                          : t('broadcasts.follow')}
                    </Button>
                  }
                />
              ))}
            </List>
          </>
        ) : null}
      </Stack>
    </Stack>
  )
}
