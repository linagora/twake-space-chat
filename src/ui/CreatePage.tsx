import { useMutation } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import { useLocation, useNavigate } from 'react-router'

import {
  Folder,
  Icon,
  Peoples,
  Previous,
  type IconProps
} from '@linagora/twake-icons'
import {
  Alert,
  Box,
  List,
  ListItem,
  ListItemAvatar,
  ListItemButton,
  ListItemText,
  Typography
} from '@linagora/twake-mui'

import { groupByInitial } from '@/domain/contact'
import { normalizeForSearch } from '@/domain/search'
import { Highlight } from '@/ds/Highlight/Highlight'
import { IconAction } from '@/ds/IconAction/IconAction'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { SearchField } from '@/ds/SearchField/SearchField'
import { Stack } from '@/ds/Stack/Stack'
import { TintedIcon } from '@/ds/TintedIcon/TintedIcon'
import { Campaign } from '@/ds/icons'

import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { createPath, type CreateKind } from './createPath'
import { useContactChoices } from './useContactChoices'
import { useI18n } from './useI18n'
import { usePresenceText } from './useStatus'

type Tint = 'primary' | 'success' | 'warning' | 'secondary'

/** What the page creates, its round icon tinted as in the mockup (D187). */
const ENTRIES: readonly {
  kind: CreateKind
  icon: IconProps['icon']
  tint: Tint
}[] = [
  { kind: 'group', icon: Peoples, tint: 'primary' },
  { kind: 'feed', icon: Campaign, tint: 'success' },
  { kind: 'space', icon: Folder, tint: 'warning' },
  { kind: 'page', icon: Campaign, tint: 'secondary' }
]

function LastSeen({ userId }: { userId: string }): ReactElement | null {
  const text = usePresenceText(userId)
  return text ? (
    <Typography variant="caption" color="text.secondary" noWrap>
      {text}
    </Typography>
  ) : null
}

/**
 * The Create page, in place of the room list (D187, D75): what can be
 * created, then the contacts A to Z, each opening its direct conversation.
 */
export function CreatePage(): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [query, setQuery] = useState('')
  const needle = normalizeForSearch(query.trim())
  const shown = useContactChoices(query)
  const open = useMutation({
    mutationFn: async (userId: string) => {
      const result = await app.rooms.startDirectChat(userId, 'pointer')
      if (!result.ok) throw new Error(result.error)
      return result.roomId
    },
    onSuccess: roomId => {
      void navigate(`/rooms/${encodeURIComponent(roomId)}`, { replace: true })
    }
  })

  return (
    <Stack grow data-testid="create-hub">
      <PaneHeader
        level={1}
        focusKey="create"
        title={t('create.hub')}
        navigation={
          <IconAction
            label={t('regions.back')}
            data-testid="create-back"
            onClick={() => {
              void navigate('/')
            }}
          >
            <Icon icon={Previous} />
          </IconAction>
        }
      />
      <Stack paddingX={2} paddingY={1}>
        <SearchField
          size="small"
          placeholder={t('rooms.search')}
          value={query}
          onChange={event => {
            setQuery(event.target.value)
          }}
          onClear={() => {
            setQuery('')
          }}
          componentsProps={{
            inputBase: { inputProps: { 'data-testid': 'create-search' } }
          }}
        />
      </Stack>
      <Stack grow scroll>
        {needle === '' ? (
          <List dense>
            {ENTRIES.map(({ kind, icon, tint }) => (
              <ListItem key={kind} disablePadding>
                <ListItemButton
                  data-testid={`create-${kind}`}
                  onClick={() => {
                    void navigate(createPath(kind, pathname))
                  }}
                >
                  <TintedIcon tint={tint}>
                    <Icon icon={icon} size={20} />
                  </TintedIcon>
                  <ListItemText primary={t(`create.new.${kind}`)} />
                </ListItemButton>
              </ListItem>
            ))}
          </List>
        ) : null}
        {open.isError ? (
          <Alert severity="error" role="alert" data-testid="contact-open-error">
            {t('contacts.openFailed')}
          </Alert>
        ) : null}
        {groupByInitial(shown).map(({ letter, people }) => (
          <Box key={letter}>
            <Stack paddingX={2} paddingY={0.5}>
              <Typography
                variant="subtitle2"
                component="h2"
                color="text.secondary"
              >
                {letter}
              </Typography>
            </Stack>
            <List dense>
              {people.map(contact => (
                <ListItem key={contact.userId} disablePadding>
                  <ListItemButton
                    data-testid="create-contact"
                    disabled={open.isPending}
                    onClick={() => {
                      open.mutate(contact.userId)
                    }}
                  >
                    <ListItemAvatar>
                      <PersonAvatar
                        name={contact.displayName}
                        mxcUrl={contact.avatarUrl}
                        size={40}
                      />
                    </ListItemAvatar>
                    <ListItemText
                      primary={
                        <Highlight text={contact.displayName} query={query} />
                      }
                      secondary={<LastSeen userId={contact.userId} />}
                    />
                  </ListItemButton>
                </ListItem>
              ))}
            </List>
          </Box>
        ))}
        {needle !== '' && shown.length === 0 ? (
          <Stack padding={2}>
            <Typography variant="body2" color="text.secondary">
              {t('contacts.noMatch')}
            </Typography>
          </Stack>
        ) : null}
      </Stack>
    </Stack>
  )
}
