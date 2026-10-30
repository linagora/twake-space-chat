import { useQuery } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import { useSearchParams } from 'react-router'

import { Download, File, Icon } from '@linagora/twake-icons'
import {
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Typography
} from '@linagora/twake-mui'

import { openCallInTwakeSpace } from '@/app/twakeSpace'
import { isGif } from '@/domain/attachment'
import { type SharedItem, type SharedLink } from '@/domain/sharedContent'
import { IconAction } from '@/ds/IconAction/IconAction'
import { LinkList, LinkRow } from '@/ds/LinkRow/LinkRow'
import { MediaGrid, MediaTile } from '@/ds/MediaGrid/MediaGrid'
import { Stack } from '@/ds/Stack/Stack'

import { useLinkPreview } from './LinkPreview'
import { useGifsOff } from './RoomGifsSection'
import { RoomImageViewer } from './RoomImageViewer'
import { useChatApp } from './chatAppContext'
import { downloadAttachment } from './downloadAttachment'
import { formatFileSize, formatShortDate } from './format'
import { sharedContentQuery } from './queries'
import { useAttachmentPreview } from './useAttachmentPreview'
import { useI18n } from './useI18n'
import { useMediaUrl } from './useMediaUrl'

export type SharedTab = 'media' | 'links' | 'files'

/** Shown at most: each tile and each link asks the homeserver once. */
// ponytail: a « show more » when rooms share hundreds of links or pictures
const SHOWN = 60

function MediaCell({
  roomId,
  item,
  onOpen
}: {
  roomId: string
  item: SharedItem
  onOpen: (item: SharedItem) => void
}): ReactElement {
  // A video shows its first frame under the play mark, from the file the
  // timeline caches too (no thumbnail is sent with a video)
  const isImage = item.attachment.kind === 'image'
  const src = useAttachmentPreview(roomId, item.messageId, item.attachment)
  return (
    <MediaTile
      label={item.attachment.name}
      src={src ?? null}
      isVideo={!isImage}
      onClick={() => {
        onOpen(item)
      }}
    />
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
  const { data } = useLinkPreview(roomId, link.url)
  // Sharp at 2x, the request the timeline shares (D508)
  const imageSrc = useMediaUrl(data?.imageMxc ?? null, 112)
  return (
    <LinkRow
      href={link.url}
      onWebLinkClick={href => openCallInTwakeSpace(href, app.meetUrl)}
      title={data?.title ?? null}
      description={data?.description ?? null}
      imageSrc={imageSrc}
    />
  )
}

/**
 * The media (a grid), links (with their preview) and files of a room, in its
 * info. A picture opens in the viewer, a video its message in the conversation.
 */
export function SharedContent({
  roomId,
  tab,
  onShown
}: {
  roomId: string
  tab: SharedTab
  /** A message opened: the info gives way to the conversation. */
  onShown: () => void
}): ReactElement {
  const { t, lang } = useI18n()
  const { app, accountKey } = useChatApp()
  const [, setSearchParams] = useSearchParams()
  const { data } = useQuery(sharedContentQuery(app, accountKey, roomId))
  const [viewed, setViewed] = useState<SharedItem | null>(null)
  const gifsOff = useGifsOff(roomId)
  // The GIFs of a room that has them off (D146) are not shown here either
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
  if (tab === 'media') {
    return (
      <>
        <MediaGrid data-testid="shared-media">
          {media.slice(0, SHOWN).map(item => (
            <MediaCell
              key={item.messageId}
              roomId={roomId}
              item={item}
              onOpen={opened => {
                app.tracking.trackUiAction({
                  name: 'shared_media_opened',
                  roomId,
                  input: 'pointer'
                })
                // A picture opens in the viewer, a video in the conversation
                if (opened.attachment.kind === 'image') {
                  setViewed(opened)
                  return
                }
                setSearchParams({ event: opened.messageId })
                onShown()
              }}
            />
          ))}
        </MediaGrid>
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
            // The date above, the download button under it (D-files)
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
            {/* A press saves the file, as its chip in the conversation does */}
            <ListItemButton data-testid="shared-file" onClick={save}>
              <ListItemIcon>
                <Icon icon={File} size={16} />
              </ListItemIcon>
              <ListItemText
                primary={item.attachment.name}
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
