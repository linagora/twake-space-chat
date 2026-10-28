import { useMutation } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import { useLocation, useNavigate } from 'react-router'

import { Icon, Peoples, Previous, type IconProps } from '@linagora/twake-icons'
import {
  Alert,
  List,
  ListItem,
  ListItemButton,
  ListItemText
} from '@linagora/twake-mui'

import { normalizeForSearch } from '@/domain/search'
import { IconAction } from '@/ds/IconAction/IconAction'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { SearchField } from '@/ds/SearchField/SearchField'
import { Stack } from '@/ds/Stack/Stack'
import { TintedIcon } from '@/ds/TintedIcon/TintedIcon'
import { Campaign, Space } from '@/ds/icons'

import { ContactSections } from './ContactSections'
import { useChatApp } from './chatAppContext'
import { createBase, createPath, type CreateKind } from './createPath'
import { useContactChoices, useRecentPeople } from './useContactChoices'
import { useI18n } from './useI18n'

/** What the page creates, its round primary icon as in the Figma (D187). */
const ENTRIES: readonly {
  kind: CreateKind
  icon: IconProps['icon']
}[] = [
  { kind: 'group', icon: Peoples },
  { kind: 'feed', icon: Campaign },
  { kind: 'space', icon: Space },
  { kind: 'page', icon: Campaign }
]

/**
 * The Create page, in the main view beside the room list (D326): what can be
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
  const recent = useRecentPeople()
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
              void navigate(createBase(pathname) || '/')
            }}
          >
            <Icon icon={Previous} />
          </IconAction>
        }
      />
      {/* Under the header, where it is seen whatever the scroll */}
      {open.isError ? (
        <Alert severity="error" role="alert" data-testid="contact-open-error">
          {open.error.message === 'unknown_user'
            ? t('contacts.unknownUser', { id: open.variables })
            : t('contacts.openFailed')}
        </Alert>
      ) : null}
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
            {ENTRIES.map(({ kind, icon }) => (
              <ListItem key={kind} disablePadding>
                <ListItemButton
                  data-testid={`create-${kind}`}
                  onClick={() => {
                    void navigate(createPath(kind, pathname))
                  }}
                >
                  <TintedIcon>
                    <Icon icon={icon} size={18} />
                  </TintedIcon>
                  <ListItemText
                    primary={t(`create.new.${kind}`)}
                    secondary={t(`create.desc.${kind}`)}
                  />
                </ListItemButton>
              </ListItem>
            ))}
          </List>
        ) : null}
        <ContactSections
          contacts={shown}
          recent={recent}
          query={query}
          rowProps={contact => ({
            'data-testid': 'create-contact',
            // The row being opened alone: a server that never answers
            // must not hold the whole list (D365)
            disabled: open.isPending && open.variables === contact.userId,
            onClick: () => {
              open.mutate(contact.userId)
            }
          })}
        />
      </Stack>
    </Stack>
  )
}
