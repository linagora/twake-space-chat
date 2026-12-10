import { useState, type ReactElement } from 'react'

import { Folder as FolderIcon, Icon, Previous } from '@linagora/twake-icons'
import {
  Alert,
  Button,
  Checkbox,
  FormControlLabel,
  List,
  ListItem,
  Popover,
  TextField,
  Typography
} from '@linagora/twake-mui'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import {
  FOLDER_CHAT_TYPES,
  folderChatTypeOf,
  isInFolder,
  type BuiltinFolder,
  type Folder,
  type FolderChatType
} from '@/domain/folders'
import { normalizeForSearch } from '@/domain/search'
import { ColorDots } from '@/ds/ColorDots/ColorDots'
import { useDense } from '@/ds/Density/Density'
import { FormColumn } from '@/ds/FormColumn/FormColumn'
import { IconAction } from '@/ds/IconAction/IconAction'
import { PillButton } from '@/ds/PillButton/PillButton'
import { roomAvatarSize } from '@/ds/RoomRow/RoomRow'
import { SearchField } from '@/ds/SearchField/SearchField'
import {
  SettingHelper,
  SettingsSection,
  useSettingsGap
} from '@/ds/SettingsSection/SettingsSection'
import { SidebarHeader } from '@/ds/SidebarHeader/SidebarHeader'
import { Stack } from '@/ds/Stack/Stack'

import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { EmojiPickerPanel } from './lazyPanels'
import { BUILTIN_LABELS, folderLabel } from './useFolders'
import { useI18n } from './useI18n'

/**
 * « Create folder » and « Edit folder » (D308, Telegram, D348): the name and
 * its emoji, the kinds of chats it takes in by itself, its colour, then the
 * chats, ticked when in it. A ticked chat not of those kinds is picked by
 * its `u.<name>` tag (D237); an unticked one of those kinds is excluded.
 * A built-in filter (D354) keeps its rule: its name, emoji and colour only.
 */
export function FolderPage({
  entries,
  folders,
  editing,
  builtin,
  onCreated,
  onClose
}: {
  entries: readonly RoomListEntry[]
  /** Every folder, in order. */
  folders: readonly Folder[]
  /** The folder being edited; absent for a new one. */
  editing?: string
  /** The built-in folder being edited. */
  builtin?: BuiltinFolder
  /** A new folder was saved: the list shows it. */
  onCreated?: (name: string) => void
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const isDense = useDense()
  const sectionGap = useSettingsGap()
  const { app } = useChatApp()
  const current = folders.find(folder =>
    builtin ? folder.builtin === builtin : folder.name === editing
  )
  const ownName = builtin ? t(BUILTIN_LABELS[builtin]) : ''
  const [name, setName] = useState(
    current ? folderLabel(current, t) : (editing ?? '')
  )
  const [emoji, setEmoji] = useState(current?.emoji)
  const [color, setColor] = useState(current?.color)
  const [include, setInclude] = useState<readonly FolderChatType[]>(
    current?.include ?? []
  )
  const [picked, setPicked] = useState<ReadonlySet<string>>(
    new Set(
      current
        ? entries
            .filter(entry => isInFolder(entry, current))
            .map(entry => entry.room.id)
        : []
    )
  )
  const [emojiAnchor, setEmojiAnchor] = useState<HTMLElement | null>(null)
  const [query, setQuery] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [isFailed, setIsFailed] = useState(false)
  const trimmed = name.trim()
  const isTaken = folders.some(
    folder =>
      folder !== current &&
      folderLabel(folder, t).toLowerCase() === trimmed.toLowerCase()
  )
  const isOfKind = (entry: RoomListEntry): boolean => {
    const type = folderChatTypeOf(entry.room)
    return type !== null && include.includes(type)
  }
  // A space is a card, not a chat: it is not filed in a folder. A room
  // without a name could not be told apart
  const needle = normalizeForSearch(query.trim())
  const choices = entries.filter(
    entry =>
      !entry.room.isSpace &&
      entry.room.name.trim() !== '' &&
      normalizeForSearch(entry.room.name).includes(needle)
  )

  const toggleType = (type: FolderChatType): void => {
    const isOn = !include.includes(type)
    setInclude(
      FOLDER_CHAT_TYPES.filter(each =>
        each === type ? isOn : include.includes(each)
      )
    )
    // The chats of that kind follow it, as the folder will
    setPicked(currentPicked => {
      const next = new Set(currentPicked)
      for (const entry of entries) {
        if (folderChatTypeOf(entry.room) !== type) continue
        if (isOn) next.add(entry.room.id)
        else next.delete(entry.room.id)
      }
      return next
    })
  }

  const save = async (): Promise<void> => {
    setIsSaving(true)
    setIsFailed(false)
    if (builtin && current) {
      // Its own name is not kept: it follows the language
      const result = await app.rooms.saveFolders(
        folders.map(folder =>
          folder === current
            ? {
                ...current,
                name: trimmed === ownName ? '' : trimmed,
                emoji,
                color
              }
            : folder
        ),
        'pointer'
      )
      setIsSaving(false)
      if (result.ok) onClose()
      else setIsFailed(true)
      return
    }
    const isRenamed = editing !== undefined && trimmed !== editing
    // Picked one by one: ticked, and not of a kind the folder takes in
    const tagged = new Set(
      entries
        .filter(entry => picked.has(entry.room.id) && !isOfKind(entry))
        .map(entry => entry.room.id)
    )
    const changes = entries.flatMap(entry => {
      const id = entry.room.id
      const wasIn = editing !== undefined && !!entry.folders?.includes(editing)
      const isIn = tagged.has(id)
      return [
        ...(isIn && (!wasIn || isRenamed)
          ? [[id, trimmed, true] as const]
          : []),
        ...(wasIn && (!isIn || isRenamed)
          ? [[id, editing, false] as const]
          : [])
      ]
    })
    const saved: Folder = {
      name: trimmed,
      ...(emoji ? { emoji } : {}),
      ...(color ? { color } : {}),
      include,
      // Of a kind it takes in, and unticked; those not listed here (hidden,
      // the assistant) stay excluded
      exclude: [
        ...(current?.exclude ?? []).filter(
          id => !entries.some(entry => entry.room.id === id)
        ),
        ...entries
          .filter(entry => !picked.has(entry.room.id) && isOfKind(entry))
          .map(entry => entry.room.id)
      ]
    }
    const results = await Promise.all([
      ...changes.map(([id, folder, isIn]) =>
        app.rooms.setRoomFolder(id, folder, isIn, 'pointer')
      ),
      app.rooms.saveFolders(
        current
          ? folders.map(folder => (folder === current ? saved : folder))
          : [...folders, saved],
        'pointer'
      )
    ])
    setIsSaving(false)
    if (results.every(result => result.ok)) {
      if (editing === undefined) onCreated?.(trimmed)
      onClose()
    } else setIsFailed(true)
  }

  return (
    <Stack grow data-testid="folder-page">
      <SidebarHeader
        focusKey="folder"
        title={
          editing === undefined && !builtin
            ? t('folders.new')
            : t('folders.edit')
        }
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
      <Stack grow scroll>
        {/* The fields and the chats in one column of 680 px (D407) */}
        <FormColumn>
          <Stack paddingX={2} paddingY={1} gap={2}>
            <Stack direction="row" align="center" gap={1}>
              <IconAction
                label={t('folders.emoji')}
                data-testid="folder-emoji"
                onClick={event => {
                  setEmojiAnchor(event.currentTarget)
                }}
              >
                {emoji ? (
                  <span aria-hidden>{emoji}</span>
                ) : (
                  <Icon icon={FolderIcon} />
                )}
              </IconAction>
              <TextField
                fullWidth
                size="small"
                label={t('folders.name')}
                value={name}
                error={isTaken}
                // A space when fine: the line is reserved, the list does not jump
                helperText={isTaken ? t('folders.taken') : ' '}
                slotProps={{
                  htmlInput: { maxLength: 60, 'data-testid': 'folder-name' }
                }}
                onChange={event => {
                  setName(event.target.value)
                }}
              />
            </Stack>
            <Popover
              anchorEl={emojiAnchor}
              open={emojiAnchor !== null}
              anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
              onClose={() => {
                setEmojiAnchor(null)
              }}
            >
              <EmojiPickerPanel
                label={t('folders.emoji')}
                labelFor={each => each}
                footer={
                  emoji ? (
                    <Button
                      size="small"
                      data-testid="folder-emoji-clear"
                      onClick={() => {
                        setEmoji(undefined)
                        setEmojiAnchor(null)
                      }}
                    >
                      {t('folders.noEmoji')}
                    </Button>
                  ) : null
                }
                onPick={each => {
                  setEmoji(each)
                  setEmojiAnchor(null)
                }}
              />
            </Popover>
            {/* A container of their own: no line above the first group */}
            <Stack gap={sectionGap}>
              {builtin ? (
                <SettingsSection
                  title={t('folders.included')}
                  data-testid="folder-rule"
                >
                  <SettingHelper>{t(`folders.rule.${builtin}`)}</SettingHelper>
                </SettingsSection>
              ) : (
                <SettingsSection
                  title={t('folders.included')}
                  data-testid="folder-types"
                >
                  <SettingHelper>{t('folders.includedHelp')}</SettingHelper>
                  <Stack>
                    {FOLDER_CHAT_TYPES.map(type => (
                      <FormControlLabel
                        key={type}
                        control={
                          <Checkbox
                            checked={include.includes(type)}
                            onChange={() => {
                              toggleType(type)
                            }}
                            slotProps={{
                              input: {
                                'data-testid': `folder-type-${type}`
                              } as object
                            }}
                          />
                        }
                        label={t(`folders.type.${type}`)}
                      />
                    ))}
                  </Stack>
                </SettingsSection>
              )}
              <SettingsSection title={t('folders.color')}>
                <SettingHelper>{t('folders.colorHelp')}</SettingHelper>
                <ColorDots
                  label={t('folders.color')}
                  value={color}
                  noneLabel={t('folders.noColor')}
                  labelFor={index => t('folders.colorN', { n: index })}
                  data-testid="folder-color"
                  onChange={setColor}
                />
              </SettingsSection>
              {builtin ? null : (
                <SettingsSection title={t('folders.chats')}>
                  <SettingHelper>{t('folders.chatsHelp')}</SettingHelper>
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
                </SettingsSection>
              )}
            </Stack>
          </Stack>
          <List dense={isDense} data-testid="folder-rooms">
            {(builtin ? [] : choices).map(entry => {
              const isExcluded = !picked.has(entry.room.id) && isOfKind(entry)
              return (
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
                      {isExcluded ? (
                        <Typography variant="caption" color="text.secondary">
                          {t('folders.excluded')}
                        </Typography>
                      ) : null}
                    </Stack>
                    <Checkbox
                      checked={picked.has(entry.room.id)}
                      data-testid="folder-room-check"
                      onChange={() => {
                        setPicked(currentPicked => {
                          const next = new Set(currentPicked)
                          if (!next.delete(entry.room.id))
                            next.add(entry.room.id)
                          return next
                        })
                      }}
                      slotProps={{ input: { 'aria-label': entry.room.name } }}
                    />
                  </Stack>
                </ListItem>
              )
            })}
          </List>
        </FormColumn>
      </Stack>
      <FormColumn>
        {isFailed ? (
          <Alert severity="error" role="alert">
            {t('folders.failed')}
          </Alert>
        ) : null}
        <PillButton
          data-testid="folder-save"
          // A folder holds a chat picked, or a kind of chats (D348)
          disabled={
            isSaving ||
            trimmed === '' ||
            isTaken ||
            (!builtin && picked.size === 0 && include.length === 0)
          }
          cancel={{
            children: t('common.cancel'),
            'data-testid': 'folder-cancel',
            onClick: onClose
          }}
          onClick={() => {
            void save()
          }}
        >
          {editing === undefined && !builtin
            ? t('folders.create')
            : t('folders.save')}
        </PillButton>
      </FormColumn>
    </Stack>
  )
}
