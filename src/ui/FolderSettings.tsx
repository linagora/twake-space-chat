import { useRef, useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import {
  Down,
  Folder as FolderIcon,
  FolderAdd,
  Icon,
  Right,
  Trash,
  Up
} from '@linagora/twake-icons'
import {
  Alert,
  Button,
  ListItem,
  ListItemText,
  Menu
} from '@linagora/twake-mui'

import {
  BUILTIN_FOLDERS,
  FOLDER_CHAT_TYPES,
  isRecommendationTaken,
  type Folder
} from '@/domain/folders'
import { folderView, isInView } from '@/domain/roomListView'
import { IconAction } from '@/ds/IconAction/IconAction'
import { ListRowButton, ListRows } from '@/ds/ListRow/ListRow'
import { MenuAction } from '@/ds/MenuAction/MenuAction'
import {
  SettingHelper,
  SettingsSection
} from '@/ds/SettingsSection/SettingsSection'
import { Stack } from '@/ds/Stack/Stack'
import { MoreVert } from '@/ds/icons'

import { ConfirmDialog } from './ConfirmDialog'
import {
  BUILTIN_LABELS,
  folderEditPath,
  folderLabel,
  useFolders
} from './useFolders'
import { useI18n } from './useI18n'

const FROM_SETTINGS = { state: { from: '/settings/folders' } }

/**
 * Settings › Folders (Telegram « Chat folders », D348): the folders in their
 * order, the built-in filters among them (D354), each to its page; a new
 * one; drag or the menu to reorder; delete; one recommended folder per kind
 * of chat, and the built-ins deleted. « All » is no folder: always first.
 */
export function FolderSettings(): ReactElement {
  const { t } = useI18n()
  const navigate = useNavigate()
  const { folders, entries, save, remove } = useFolders()
  const [menu, setMenu] = useState<{ index: number; anchor: HTMLElement }>()
  const [toDelete, setToDelete] = useState<Folder>()
  const [isFailed, setIsFailed] = useState(false)
  const dragged = useRef<number | null>(null)

  const run = async (action: Promise<{ ok: boolean }>): Promise<void> => {
    setIsFailed(!(await action).ok)
  }
  const move = (from: number, to: number): void => {
    if (from === to || to < 0 || to >= folders.length) return
    const next = [...folders]
    const [folder] = next.splice(from, 1)
    if (folder) next.splice(to, 0, folder)
    void run(save(next))
  }
  const names = new Set(
    folders.map(folder => folderLabel(folder, t).toLowerCase())
  )
  const recommended = FOLDER_CHAT_TYPES.filter(
    type =>
      !isRecommendationTaken(type, folders) &&
      !names.has(t(`folders.type.${type}`).toLowerCase())
  )
  const deleted = BUILTIN_FOLDERS.filter(
    builtin => !folders.some(folder => folder.builtin === builtin)
  )
  const open = (folder: Folder): void => {
    void navigate(folderEditPath(folder), FROM_SETTINGS)
  }

  return (
    <>
      <SettingHelper>{t('folders.intro')}</SettingHelper>
      {isFailed ? (
        <Alert severity="error" role="alert">
          {t('folders.failed')}
        </Alert>
      ) : null}
      <SettingsSection title={t('folders.title')}>
        <ListRows data-testid="folder-list">
          {folders.map((folder, index) => (
            <ListItem
              key={folderView(folder)}
              disablePadding
              data-testid="folder-row"
              // Native drag: the menu moves a folder by the keyboard. The row
              // is the drop zone; only its button is dragged (below), so the
              // drag image is the visible button, not the full-width li.
              onDragOver={event => {
                event.preventDefault()
              }}
              onDrop={event => {
                event.preventDefault()
                if (dragged.current !== null) move(dragged.current, index)
                dragged.current = null
              }}
              secondaryAction={
                <IconAction
                  label={t('folders.actions', {
                    name: folderLabel(folder, t)
                  })}
                  data-testid="folder-row-menu"
                  onClick={event => {
                    setMenu({ index, anchor: event.currentTarget })
                  }}
                >
                  <Icon icon={MoreVert} />
                </IconAction>
              }
            >
              <ListRowButton
                data-testid="folder-row-open"
                draggable
                onDragStart={() => {
                  dragged.current = index
                }}
                onClick={() => {
                  open(folder)
                }}
              >
                {folder.emoji ? (
                  <span aria-hidden>{folder.emoji}</span>
                ) : (
                  <Icon
                    icon={FolderIcon}
                    aria-hidden
                    color={folder.color ?? 'currentColor'}
                  />
                )}
                <ListItemText
                  primary={folderLabel(folder, t)}
                  secondary={t('folders.count', {
                    smart_count: entries.filter(entry =>
                      isInView(entry, folderView(folder), entries, [folder])
                    ).length
                  })}
                />
                <Icon icon={Right} aria-hidden />
              </ListRowButton>
            </ListItem>
          ))}
          <ListItem disablePadding>
            <ListRowButton
              data-testid="folder-new"
              onClick={() => {
                void navigate('/folders/new', FROM_SETTINGS)
              }}
            >
              {/* Drawn as the folders above it: same icon size and colour */}
              <Icon icon={FolderAdd} aria-hidden />
              <ListItemText primary={t('folders.new')} />
            </ListRowButton>
          </ListItem>
        </ListRows>
        <SettingHelper>
          {folders.length === 0 ? t('folders.empty') : t('folders.hint')}
        </SettingHelper>
      </SettingsSection>
      {recommended.length > 0 || deleted.length > 0 ? (
        <SettingsSection
          title={t('folders.recommended')}
          data-testid="folder-recommended"
        >
          <ListRows>
            {deleted.map(builtin => (
              <ListItem
                key={builtin}
                data-testid={`folder-recommended-${builtin}`}
              >
                <Stack grow>
                  <ListItemText
                    primary={t(BUILTIN_LABELS[builtin])}
                    secondary={t(`folders.rule.${builtin}`)}
                    slotProps={{ secondary: { noWrap: false } }}
                  />
                </Stack>
                <Button
                  size="small"
                  variant="outlined"
                  data-testid={`folder-add-${builtin}`}
                  onClick={() => {
                    void run(
                      save([
                        ...folders,
                        { builtin, name: '', include: [], exclude: [] }
                      ])
                    )
                  }}
                >
                  {t('folders.add')}
                </Button>
              </ListItem>
            ))}
            {recommended.map(type => (
              <ListItem key={type} data-testid={`folder-recommended-${type}`}>
                <Stack grow>
                  <ListItemText
                    primary={t(`folders.type.${type}`)}
                    secondary={t(`folders.recommend.${type}`)}
                    slotProps={{ secondary: { noWrap: false } }}
                  />
                </Stack>
                <Button
                  size="small"
                  variant="outlined"
                  data-testid={`folder-add-${type}`}
                  onClick={() => {
                    void run(
                      save([
                        ...folders,
                        {
                          name: t(`folders.type.${type}`),
                          include: [type],
                          exclude: []
                        }
                      ])
                    )
                  }}
                >
                  {t('folders.add')}
                </Button>
              </ListItem>
            ))}
          </ListRows>
        </SettingsSection>
      ) : null}
      {menu ? (
        <Menu
          open
          anchorEl={menu.anchor}
          onClose={() => {
            setMenu(undefined)
          }}
        >
          {menu.index > 0 ? (
            <MenuAction
              icon={<Icon icon={Up} size={16} />}
              label={t('folders.moveUp')}
              data-testid="folder-move-up"
              onClick={() => {
                move(menu.index, menu.index - 1)
                setMenu(undefined)
              }}
            />
          ) : null}
          {menu.index < folders.length - 1 ? (
            <MenuAction
              icon={<Icon icon={Down} size={16} />}
              label={t('folders.moveDown')}
              data-testid="folder-move-down"
              onClick={() => {
                move(menu.index, menu.index + 1)
                setMenu(undefined)
              }}
            />
          ) : null}
          <MenuAction
            icon={<Icon icon={Trash} size={16} />}
            label={t('folders.delete')}
            isDestructive
            data-testid="folder-delete"
            onClick={() => {
              setToDelete(folders[menu.index])
              setMenu(undefined)
            }}
          />
        </Menu>
      ) : null}
      <ConfirmDialog
        data-testid="delete-folder-confirm"
        open={toDelete !== undefined}
        title={t('folders.deleteTitle')}
        text={t('folders.deleteText')}
        confirmLabel={t('folders.delete')}
        onClose={() => {
          setToDelete(undefined)
        }}
        onConfirm={() => {
          if (toDelete !== undefined) void run(remove(toDelete))
        }}
      />
    </>
  )
}
