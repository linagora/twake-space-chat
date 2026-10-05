import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import { Copy, Icon } from '@linagora/twake-icons'
import {
  Avatar,
  Box,
  Button,
  getInitials,
  IconButton,
  Link,
  List,
  ListItem,
  ListItemText,
  nameToColor,
  SearchBar,
  Tab,
  Tabs,
  Typography
} from '@linagora/twake-mui'

import { type SearchMessagesResult } from '@/application/useCases/roomActions'

import { useChatApp } from './chatAppContext'
import { chatKeys, chatViewQuery, sharedContentQuery } from './queries'
import { useI18n } from './useI18n'

type SharedTab = 'media' | 'links' | 'files'

function SharedList({
  roomId,
  tab
}: {
  roomId: string
  tab: SharedTab
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data } = useQuery(sharedContentQuery(app, accountKey, roomId))
  const rows: { key: string; label: string; href?: string }[] =
    tab === 'links'
      ? (data?.links ?? []).map(link => ({
          key: `${link.messageId}${link.url}`,
          label: link.url,
          href: link.url
        }))
      : (data?.[tab] ?? []).map(item => ({
          key: item.messageId,
          label: item.attachment.name
        }))

  if (rows.length === 0) {
    return (
      <Typography color="text.secondary" sx={{ p: 2 }}>
        {t('info.nothing')}
      </Typography>
    )
  }
  return (
    <List dense data-testid={`shared-${tab}`}>
      {rows.map(row => (
        <ListItem key={row.key}>
          <ListItemText
            primary={
              row.href ? (
                <Link href={row.href} target="_blank" rel="noreferrer noopener">
                  {row.label}
                </Link>
              ) : (
                row.label
              )
            }
            slotProps={{ primary: { noWrap: true } }}
          />
        </ListItem>
      ))}
    </List>
  )
}

function RoomSearch({ roomId }: { roomId: string }): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const [query, setQuery] = useState('')
  const [result, setResult] = useState<SearchMessagesResult | null>(null)
  const search = useMutation({
    mutationFn: (text: string) => app.searchMessages(roomId, text, 'keyboard'),
    onSuccess: setResult
  })

  return (
    <Box sx={{ px: 2, pb: 1 }}>
      <form
        onSubmit={event => {
          event.preventDefault()
          search.mutate(query)
        }}
      >
        <SearchBar
          size="small"
          placeholder={t('info.searchPlaceholder')}
          value={query}
          onChange={event => {
            setQuery(event.target.value)
          }}
          onClear={() => {
            setQuery('')
            setResult(null)
          }}
          componentsProps={{
            inputBase: { inputProps: { 'data-testid': 'room-search' } }
          }}
        />
      </form>
      {result?.ok ? (
        <Box data-testid="search-results" sx={{ mt: 1 }}>
          <Typography variant="caption" color="text.secondary">
            {result.messages.length === 0
              ? t('info.searchNone')
              : t('info.searchResults', { count: result.messages.length })}
            {result.isComplete ? '' : ` ${t('info.searchIncomplete')}`}
          </Typography>
          <List dense>
            {result.messages.slice(0, 20).map(message => (
              <ListItem key={message.id} disableGutters>
                <ListItemText
                  primary={message.text || message.attachment?.name}
                  secondary={message.senderName}
                  slotProps={{ primary: { noWrap: true } }}
                />
              </ListItem>
            ))}
          </List>
        </Box>
      ) : null}
    </Box>
  )
}

export function InfoPanel({ roomId }: { roomId: string }): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const { data: view } = useQuery(chatViewQuery(app, accountKey, roomId))
  const [tab, setTab] = useState<SharedTab>('media')
  const [isSearching, setIsSearching] = useState(false)
  const [isCopied, setIsCopied] = useState(false)
  const toggleMute = useMutation({
    mutationFn: (isMuted: boolean) =>
      app.setRoomMuted(roomId, isMuted, 'pointer'),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: chatKeys.chatView(accountKey, roomId)
      })
  })

  const info = view?.info
  if (!info) return null

  const copyAlias = async (alias: string): Promise<void> => {
    await navigator.clipboard.writeText(alias)
    setIsCopied(true)
  }

  return (
    <Box data-testid="info-panel">
      <Box sx={{ textAlign: 'center', p: 3 }}>
        <Avatar
          size="xl"
          color={nameToColor(info.name)}
          sx={{ mx: 'auto', mb: 1 }}
        >
          {getInitials(info.name, '')}
        </Avatar>
        <Typography variant="h6" component="h2">
          {info.name}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {t('info.members', { count: info.memberCount })}
        </Typography>
      </Box>
      <Box sx={{ display: 'flex', gap: 1, px: 2, pb: 2 }}>
        <Button
          fullWidth
          variant="outlined"
          data-testid="mute"
          disabled={toggleMute.isPending}
          onClick={() => {
            toggleMute.mutate(!info.isMuted)
          }}
        >
          {info.isMuted ? t('info.unmute') : t('info.mute')}
        </Button>
        <Button
          fullWidth
          variant="outlined"
          onClick={() => {
            setIsSearching(open => !open)
          }}
        >
          {t('info.search')}
        </Button>
      </Box>
      {isSearching ? <RoomSearch roomId={roomId} /> : null}
      {info.description ? (
        <Box sx={{ px: 2, pb: 2 }}>
          <Typography variant="caption" color="text.secondary">
            {t('info.description')}
          </Typography>
          <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>
            {info.description}
          </Typography>
        </Box>
      ) : null}
      {info.shareAlias ? (
        <Box
          sx={{ px: 2, pb: 2, display: 'flex', alignItems: 'center', gap: 1 }}
        >
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="caption" color="text.secondary">
              {t('info.shareLink')}
            </Typography>
            <Typography variant="body2" noWrap>
              {info.shareAlias}
            </Typography>
          </Box>
          <IconButton
            aria-label={isCopied ? t('info.copied') : t('info.copy')}
            title={isCopied ? t('info.copied') : t('info.copy')}
            onClick={() => {
              void copyAlias(info.shareAlias ?? '')
            }}
          >
            <Icon icon={Copy} />
          </IconButton>
        </Box>
      ) : null}
      <Tabs
        value={tab}
        narrowed
        variant="fullWidth"
        onChange={(_event, next: SharedTab) => {
          setTab(next)
        }}
      >
        <Tab value="media" label={t('info.media')} />
        <Tab value="links" label={t('info.links')} />
        <Tab value="files" label={t('info.files')} />
      </Tabs>
      <SharedList roomId={roomId} tab={tab} />
    </Box>
  )
}
