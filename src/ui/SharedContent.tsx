import { useQuery } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import { Download, File, Icon } from '@linagora/twake-icons'
import {
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Menu,
  Typography
} from '@linagora/twake-mui'

import { openCallInTwakeSpace } from '@/app/twakeSpace'
import { isGif } from '@/domain/attachment'
import { type SharedItem, type SharedLink } from '@/domain/sharedContent'
import { IconAction } from '@/ds/IconAction/IconAction'
import { LinkList, LinkRow } from '@/ds/LinkRow/LinkRow'
import { MediaGrid, MediaTile } from '@/ds/MediaGrid/MediaGrid'
import { MenuAction } from '@/ds/MenuAction/MenuAction'
import { FileNameCut } from '@/ds/MiddleCut/MiddleCut'
import { Stack } from '@/ds/Stack/Stack'
import { OpenInFull } from '@/ds/icons'

import { useLinkPreview } from './LinkPreview'
import { useGifsOff } from './RoomGifsSection'
import { useChatApp } from './chatAppContext'
import { downloadAttachment } from './downloadAttachment'
import { formatFileSize, formatShortDate } from './format'
import { RoomImageViewer } from './lazyPanels'
import { sharedContentQuery } from './queries'
import { useSmallPreview } from './useAttachmentPreview'
import { useDocs } from './useDocs'
import { useI18n } from './useI18n'
import { useMediaUrl } from './useMediaUrl'

export type SharedTab = 'media' | 'links' | 'files'

const SHOWN = 60

function MediaCell({
  roomId,
  item,
  onOpen,
  onMenu
}: {
  roomId: string
  item: SharedItem
  onOpen: (item: SharedItem) => void
  onMenu: (menu: TileMenu) => void
}): ReactElement {
  const isImage = item.attachment.kind === 'image'
  const src = useSmallPreview(roomId, item.messageId, item.attachment)
  return (
    <MediaTile
      label={item.attachment.name}
      src={src ?? null}
      isVideo={!isImage}
      onClick={() => {
        onOpen(item)
      }}
      onContextMenu={event => {
        event.preventDefault()
        onMenu({ item, top: event.clientY, left: event.clientX })
      }}
    />
  )
}

interface TileMenu {
  item: SharedItem
  top: number
  left: number
}

function SharedMedia({
  roomId,
  media
}: {
  roomId: string
  media: SharedItem[]
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const [viewed, setViewed] = useState<SharedItem | null>(null)
  const [menu, setMenu] = useState<TileMenu | null>(null)
  const open = (item: SharedItem): void => {
    app.tracking.trackUiAction({
      name: 'shared_media_opened',
      roomId,
      input: 'pointer'
    })
    setViewed(item)
  }
  const closeMenu = (): void => {
    setMenu(null)
  }
  return (
    <>
      <MediaGrid data-testid="shared-media">
        {media.slice(0, SHOWN).map(item => (
          <MediaCell
            key={item.messageId}
            roomId={roomId}
            item={item}
            onOpen={open}
            onMenu={setMenu}
          />
        ))}
      </MediaGrid>
      {menu ? (
        <Menu
          open
          onClose={closeMenu}
          anchorReference="anchorPosition"
          anchorPosition={menu}
          transitionDuration={0}
          data-testid="shared-media-menu"
          slotProps={{ list: { 'aria-label': menu.item.attachment.name } }}
        >
          <MenuAction
            icon={<Icon icon={OpenInFull} />}
            label={t('chat.openImage', { name: menu.item.attachment.name })}
            data-testid="shared-media-open"
            onClick={() => {
              closeMenu()
              open(menu.item)
            }}
          />
          <MenuAction
            icon={<Icon icon={Download} />}
            label={t('chat.downloadFile')}
            data-testid="shared-media-download"
            onClick={() => {
              closeMenu()
              void downloadAttachment(
                app,
                roomId,
                menu.item.messageId,
                menu.item.attachment
              )
            }}
          />
        </Menu>
      ) : null}
      {viewed ? (
        <RoomImageViewer
          roomId={roomId}
          start={viewed}
          onClose={() => {
            setViewed(null)
          }}
        />
      ) : null}
    </>
  )
}

function SharedLinkRow({
  roomId,
  link
}: {
  roomId: string
  link: SharedLink
}): ReactElement {
  const { app } = useChatApp()
  const { openLink, dialog } = useDocs(roomId)
  const { data } = useLinkPreview(roomId, link.url)
  const imageSrc = useMediaUrl(data?.imageMxc ?? null, 112)
  return (
    <>
      <LinkRow
        href={link.url}
        onWebLinkClick={href =>
          openLink(href) || openCallInTwakeSpace(href, app.meetUrl)
        }
        title={data?.title ?? null}
        description={data?.description ?? null}
        imageSrc={imageSrc}
      />
      {dialog}
    </>
  )
}

export function SharedContent({
  roomId,
  tab
}: {
  roomId: string
  tab: SharedTab
}): ReactElement {
  const { t, lang } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data } = useQuery(sharedContentQuery(app, accountKey, roomId))
  const gifsOff = useGifsOff(roomId)
  const media = (data?.media ?? []).filter(
    item => !gifsOff || !isGif(item.attachment)
  )
  const items = tab === 'media' ? media : (data?.[tab] ?? [])

  if (items.length === 0) {
    return (
      <Stack padding={2}>
        <Typography variant="body2" color="text.secondary">
          {t('info.nothing')}
        </Typography>
      </Stack>
    )
  }
  if (tab === 'media') return <SharedMedia roomId={roomId} media={media} />
  if (tab === 'links') {
    return (
      <LinkList data-testid="shared-links">
        {(data?.links ?? []).slice(0, SHOWN).map(link => (
          <SharedLinkRow
            key={`${link.messageId}${link.url}`}
            roomId={roomId}
            link={link}
          />
        ))}
      </LinkList>
    )
  }
  return (
    <List dense data-testid="shared-files">
      {(data?.files ?? []).map(item => {
        const save = (): void => {
          void downloadAttachment(app, roomId, item.messageId, item.attachment)
        }
        return (
          <ListItem
            key={item.messageId}
            disablePadding
            secondaryAction={
              <Stack align="end">
                <Typography variant="caption" color="text.secondary">
                  {formatShortDate(item.sentAt)}
                </Typography>
                <IconAction
                  size="small"
                  label={t('chat.download', { name: item.attachment.name })}
                  data-testid="shared-file-download"
                  onClick={save}
                >
                  <Icon icon={Download} />
                </IconAction>
              </Stack>
            }
          >
            <ListItemButton data-testid="shared-file" onClick={save}>
              <ListItemIcon>
                <Icon icon={File} size={16} />
              </ListItemIcon>
              <ListItemText
                primary={<FileNameCut name={item.attachment.name} />}
                secondary={[
                  item.senderName,
                  ...(item.attachment.size === null
                    ? []
                    : [formatFileSize(item.attachment.size, lang)])
                ].join(' · ')}
                slotProps={{ primary: { variant: 'body2', noWrap: true } }}
              />
            </ListItemButton>
          </ListItem>
        )
      })}
    </List>
  )
}
