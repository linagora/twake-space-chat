import { useState, type ReactElement } from 'react'

import { Icon, Previous } from '@linagora/twake-icons'
import {
  Alert,
  Button,
  Checkbox,
  List,
  ListItem,
  TextField,
  Typography
} from '@linagora/twake-mui'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { normalizeForSearch } from '@/domain/search'
import { useDense } from '@/ds/Density/Density'
import { IconAction } from '@/ds/IconAction/IconAction'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { roomAvatarSize } from '@/ds/RoomRow/RoomRow'
import { SearchField } from '@/ds/SearchField/SearchField'
import { Stack } from '@/ds/Stack/Stack'

import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

/**
 * « Create folder » and « Edit folder » (D237, Figma Folders), in place of
 * the room list: the name, the chats ticked, Cancel / Save. A folder is a
 * `u.<name>` tag on its rooms, so it exists as long as one room is in it.
 */
export function FolderPage({
  entries,
  folders,
  editing,
  onCreated,
  onClose
}: {
  entries: readonly RoomListEntry[]
  /** The names taken. */
  folders: readonly string[]
  /** The folder being edited; absent for a new one. */
  editing?: string
  /** A new folder was saved: the list shows it. */
  onCreated?: (name: string) => void
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const isDense = useDense()
  const { app } = useChatApp()
  const [name, setName] = useState(editing ?? '')
  const [picked, setPicked] = useState<ReadonlySet<string>>(
    new Set(
      editing === undefined
        ? []
        : entries
            .filter(entry => entry.folders?.includes(editing))
            .map(entry => entry.room.id)
    )
  )
  const [query, setQuery] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [isFailed, setIsFailed] = useState(false)
  const trimmed = name.trim()
  const isTaken =
    trimmed !== editing &&
    folders.some(folder => folder.toLowerCase() === trimmed.toLowerCase())
  // A space is a card, not a chat: it is not filed in a folder. A room
  // without a name could not be told apart
  const needle = normalizeForSearch(query.trim())
  const choices = entries.filter(
    entry =>
      !entry.room.isSpace &&
      entry.room.name.trim() !== '' &&
      normalizeForSearch(entry.room.name).includes(needle)
  )

  const save = async (): Promise<void> => {
    setIsSaving(true)
    setIsFailed(false)
    const isRenamed = editing !== undefined && trimmed !== editing
    const changes = entries.flatMap(entry => {
      const id = entry.room.id
      const wasIn = editing !== undefined && !!entry.folders?.includes(editing)
      const isIn = picked.has(id)
      return [
        ...(isIn && (!wasIn || isRenamed)
          ? [[id, trimmed, true] as const]
          : []),
        ...(wasIn && (!isIn || isRenamed)
          ? [[id, editing, false] as const]
          : [])
      ]
    })
    const results = await Promise.all(
      changes.map(([id, folder, isIn]) =>
        app.rooms.setRoomFolder(id, folder, isIn, 'pointer')
      )
    )
    setIsSaving(false)
    if (results.every(result => result.ok)) {
      if (editing === undefined) onCreated?.(trimmed)
      onClose()
    } else setIsFailed(true)
  }

  return (
    <Stack grow data-testid="folder-page">
      <PaneHeader
        level={1}
        focusKey="folder"
        isSidebar
        title={editing === undefined ? t('folders.new') : t('folders.edit')}
        navigation={
          <IconAction
            label={t('regions.back')}
            data-testid="folder-back"
            onClick={onClose}
          >
            <Icon icon={Previous} />
          </IconAction>
        }
      />
      <Stack paddingX={2} paddingY={1} gap={1}>
        <TextField
          fullWidth
          size="small"
          label={t('folders.name')}
          value={name}
          error={isTaken}
          helperText={isTaken ? t('folders.taken') : undefined}
          slotProps={{
            htmlInput: { maxLength: 60, 'data-testid': 'folder-name' }
          }}
          onChange={event => {
            setName(event.target.value)
          }}
        />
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
            inputBase: { inputProps: { 'data-testid': 'folder-search' } }
          }}
        />
      </Stack>
      <Stack paddingX={2}>
        <Typography variant="subtitle2" component="h2">
          {t('rooms.heading')}
        </Typography>
      </Stack>
      <Stack grow scroll>
        <List dense={isDense} data-testid="folder-rooms">
          {choices.map(entry => (
            <ListItem key={entry.room.id} disablePadding divider>
              <Stack
                component="label"
                direction="row"
                align="center"
                gap={1}
                paddingX={2}
                paddingY={1}
                grow
                data-testid="folder-room-option"
              >
                <PersonAvatar
                  name={entry.room.name}
                  mxcUrl={entry.room.avatarUrl ?? null}
                  size={roomAvatarSize(0, isDense)}
                />
                <Stack grow>
                  <Typography variant="body1" noWrap>
                    {entry.room.name}
                  </Typography>
                </Stack>
                <Checkbox
                  checked={picked.has(entry.room.id)}
                  onChange={() => {
                    setPicked(current => {
                      const next = new Set(current)
                      if (!next.delete(entry.room.id)) next.add(entry.room.id)
                      return next
                    })
                  }}
                  slotProps={{ input: { 'aria-label': entry.room.name } }}
                />
              </Stack>
            </ListItem>
          ))}
        </List>
      </Stack>
      {isFailed ? (
        <Alert severity="error" role="alert">
          {t('folders.failed')}
        </Alert>
      ) : null}
      <Stack direction="row" gap={1} padding={2}>
        <Button
          fullWidth
          variant="outlined"
          data-testid="folder-cancel"
          onClick={onClose}
        >
          {t('common.cancel')}
        </Button>
        <Button
          fullWidth
          variant="contained"
          data-testid="folder-save"
          disabled={isSaving || trimmed === '' || isTaken || picked.size === 0}
          onClick={() => {
            void save()
          }}
        >
          {editing === undefined ? t('folders.create') : t('folders.save')}
        </Button>
      </Stack>
    </Stack>
  )
}
