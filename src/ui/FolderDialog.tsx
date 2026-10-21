import { useId, useState, type ReactElement } from 'react'

import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  List,
  ListItem,
  TextField,
  Typography
} from '@linagora/twake-mui'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { normalizeForSearch } from '@/domain/search'
import { SearchField } from '@/ds/SearchField/SearchField'
import { Stack } from '@/ds/Stack/Stack'

import { ClosableDialogTitle } from './ClosableDialogTitle'
import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

/**
 * « New folder » and « Rename » (D237): a name, then, for a new folder, the
 * chats to put in it. A folder is a `u.<name>` tag on its rooms, so it
 * exists as long as one room is in it.
 */
export function FolderDialog({
  entries,
  folders,
  renaming,
  onClose
}: {
  entries: readonly RoomListEntry[]
  /** The names taken. */
  folders: readonly string[]
  /** The folder being renamed; absent for a new one. */
  renaming?: string
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const titleId = useId()
  const [name, setName] = useState(renaming ?? '')
  const [isPicking, setIsPicking] = useState(false)
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const [query, setQuery] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [isFailed, setIsFailed] = useState(false)
  const trimmed = name.trim()
  const isTaken =
    trimmed !== renaming &&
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
    const changes =
      renaming === undefined
        ? [...picked].map(id => [id, trimmed, true] as const)
        : entries
            .filter(entry => entry.folders?.includes(renaming))
            .flatMap(entry => [
              [entry.room.id, trimmed, true] as const,
              [entry.room.id, renaming, false] as const
            ])
    const results = await Promise.all(
      changes.map(([id, folder, isIn]) =>
        app.rooms.setRoomFolder(id, folder, isIn, 'pointer')
      )
    )
    setIsSaving(false)
    if (results.every(result => result.ok)) onClose()
    else setIsFailed(true)
  }

  return (
    <Dialog
      open
      fullWidth
      size="small"
      aria-labelledby={titleId}
      onClose={onClose}
    >
      <ClosableDialogTitle id={titleId} onClose={onClose}>
        {renaming === undefined ? t('folders.new') : t('folders.rename')}
      </ClosableDialogTitle>
      <DialogContent dividers={isPicking}>
        {isPicking ? (
          <>
            <Typography variant="body2" color="text.secondary">
              {t('folders.pick', { name: trimmed })}
            </Typography>
            <Stack paddingY={1}>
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
                  inputBase: {
                    inputProps: { 'data-testid': 'folder-search' }
                  }
                }}
              />
            </Stack>
            <List data-testid="folder-rooms">
              {choices.map(entry => {
                const labelId = `${titleId}-${entry.room.id}`
                return (
                  <ListItem key={entry.room.id} disablePadding divider>
                    <Stack
                      component="label"
                      direction="row"
                      align="center"
                      gap={1}
                      paddingY={1}
                      grow
                      data-testid="folder-room-option"
                    >
                      <Checkbox
                        checked={picked.has(entry.room.id)}
                        onChange={() => {
                          setPicked(current => {
                            const next = new Set(current)
                            if (!next.delete(entry.room.id))
                              next.add(entry.room.id)
                            return next
                          })
                        }}
                        slotProps={{ input: { 'aria-labelledby': labelId } }}
                      />
                      <PersonAvatar
                        name={entry.room.name}
                        mxcUrl={entry.room.avatarUrl ?? null}
                        size={40}
                      />
                      <Typography id={labelId} variant="body1" noWrap>
                        {entry.room.name}
                      </Typography>
                    </Stack>
                  </ListItem>
                )
              })}
            </List>
          </>
        ) : (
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
        )}
        {isFailed ? (
          <Alert severity="error" role="alert">
            {t('folders.failed')}
          </Alert>
        ) : null}
      </DialogContent>
      <DialogActions>
        {renaming === undefined && !isPicking ? (
          <Button
            variant="contained"
            data-testid="folder-next"
            disabled={trimmed === '' || isTaken}
            onClick={() => {
              setIsPicking(true)
            }}
          >
            {t('create.next')}
          </Button>
        ) : (
          <Button
            variant="contained"
            data-testid="folder-save"
            disabled={
              isSaving ||
              trimmed === '' ||
              isTaken ||
              (renaming === undefined && picked.size === 0)
            }
            onClick={() => {
              void save()
            }}
          >
            {renaming === undefined ? t('folders.create') : t('folders.save')}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  )
}
