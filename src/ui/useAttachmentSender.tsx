import { type ReactElement, type RefObject } from 'react'

import { type Mention } from '@/domain/mention'
import { randomId } from '@/domain/randomId'
import { type ComposerAttachments } from '@/ds/Composer/AttachmentStrip'
import { type ComposerSuggestion } from '@/ds/Composer/Composer'

import { OutgoingAlbums } from './OutgoingAlbums'
import { OutgoingList } from './OutgoingList'
import { StagedViewer } from './StagedViewer'
import { splitGallery } from './outgoingAlbum'
import { type StagedFile } from './outgoingFiles'
import { pickedMentions } from './pickedMentions'
import { stagedTile } from './stagedTile'
import { useI18n, type Translate } from './useI18n'
import { useOutgoingAlbums } from './useOutgoingAlbums'
import { useOutgoingQueue } from './useOutgoingQueue'
import { useStagedFiles } from './useStagedFiles'

function stagedStrip(
  staged: readonly StagedFile[],
  t: Translate,
  onOpen: (id: string | null) => void,
  onRemove: (id: string) => void
): ComposerAttachments {
  return {
    items: staged.map(({ id, file, previewUrl }) =>
      stagedTile(file, previewUrl, id)
    ),
    openLabel: name => t('chat.openAttachment', { name }),
    removeLabel: name => t('chat.removeAttachment', { name }),
    onOpen,
    onRemove
  }
}

function queueBatch(
  staged: readonly StagedFile[],
  queue: ReturnType<typeof useOutgoingQueue>['queue'],
  caption: string,
  mentions: Mention[],
  replyToId: string | null
): void {
  const batch = randomId()
  const last = staged.length - 1
  staged.forEach((item, index) => {
    queue(
      item,
      index === last ? caption : '',
      index === last ? mentions : [],
      index === 0 ? replyToId : null,
      batch
    )
  })
}

function sendStaged(
  staged: readonly StagedFile[],
  caption: string,
  mentions: Mention[],
  replyToId: string | null,
  addAlbum: ReturnType<typeof useOutgoingAlbums>['add'],
  queue: ReturnType<typeof useOutgoingQueue>['queue']
): void {
  const { media, others } = splitGallery(staged)
  const hasGallery = media.length > 0
  if (hasGallery) addAlbum(media, caption, mentions, replyToId)
  if (others.length > 0)
    queueBatch(
      others,
      queue,
      hasGallery ? '' : caption,
      hasGallery ? [] : mentions,
      hasGallery ? null : replyToId
    )
}

export function useAttachmentSender(
  roomId: string,
  threadId: string | null,
  report: (problem: string | null) => void,
  reply?: { id: string | null; clear: () => void },
  composerFocus?: RefObject<(() => void) | null>
): {
  send: (files: readonly File[]) => void
  isSending: boolean
  progress: number | null
  composerAttachments: ComposerAttachments | undefined
  confirm: (caption: string, picked: readonly ComposerSuggestion[]) => void
  viewer: ReactElement | null
  outgoing: ReactElement | null
} {
  const { t } = useI18n()
  const { outgoing, progress, currentId, queue, stop, retry, discard } =
    useOutgoingQueue(roomId, threadId, report)
  const galleries = useOutgoingAlbums(roomId, threadId, report)
  const waiting = useStagedFiles(roomId, threadId, report, composerFocus)
  const { staged, viewing, setViewingId } = waiting

  const confirm = (
    caption: string,
    picked: readonly ComposerSuggestion[]
  ): void => {
    if (staged.length === 0) return
    const replyToId = reply?.id ?? null
    if (replyToId) reply?.clear()
    waiting.empty()
    sendStaged(
      staged,
      caption,
      pickedMentions(picked),
      replyToId,
      galleries.add,
      queue
    )
  }

  return {
    send: waiting.add,
    isSending:
      outgoing.some(entry => !entry.isFailed) || galleries.albums.length > 0,
    progress,
    confirm,
    composerAttachments:
      staged.length > 0
        ? stagedStrip(staged, t, setViewingId, waiting.remove)
        : undefined,
    viewer: viewing ? (
      <StagedViewer
        item={viewing}
        onClose={() => {
          setViewingId(null)
        }}
      />
    ) : null,
    outgoing:
      outgoing.length > 0 || galleries.albums.length > 0 ? (
        <>
          <OutgoingAlbums
            albums={galleries.albums}
            onCancel={galleries.stop}
            onRetry={galleries.retry}
            onDiscard={galleries.discard}
          />
          <OutgoingList
            entries={outgoing}
            currentId={currentId}
            progress={progress}
            onCancel={stop}
            onRetry={retry}
            onDiscard={discard}
          />
        </>
      ) : null
  }
}
