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

/** The tiles of the waiting files, for the composer (D136). */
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

/**
 * Queues the files confirmed together as one album (D89, #567): the first
 * answers the reply, the last carries the caption and the mentions.
 */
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

/**
 * Sends the confirmed files: the pictures and videos as one album when there
 * are two or more, the rest as messages of their own. The caption is the
 * album's, or else the last file's (D89).
 */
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

/**
 * Sends files picked, dropped or pasted, in the room or in a thread. They
 * wait as tiles above the text field (`composerAttachments`, D136); nothing
 * leaves before the composer sends them with `confirm`, all at once, its text
 * as the caption of the last file, so that images sent together stay one
 * album (D89). A tile opens its file alone in `viewer`.
 * Each file shows at once in `outgoing`, from the file itself, with the
 * progress of its upload and a button to stop it, until it is sent; one that
 * failed stays there, to send again or drop (D322). `isSending` and
 * `progress` (0 to 100 of the file going up, null before the first byte) are
 * for the rest of the pane. A failure goes to `report` in words.
 */
export function useAttachmentSender(
  roomId: string,
  threadId: string | null,
  report: (problem: string | null) => void,
  /** The reply in progress: the file answers it, then the reply ends. */
  reply?: { id: string | null; clear: () => void },
  /** A file taken out of the waiting ones: the focus goes back to the composer. */
  composerFocus?: RefObject<(() => void) | null>
): {
  send: (files: readonly File[]) => void
  isSending: boolean
  progress: number | null
  /** The files waiting, for the composer; undefined when none. */
  composerAttachments: ComposerAttachments | undefined
  /** Sends the waiting files, `caption` being the text of the composer. */
  confirm: (caption: string, picked: readonly ComposerSuggestion[]) => void
  /** The viewer of a waiting file, when one is open. */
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
    // Taken now: the reply may end before the upload starts. The first file
    // answers it, the caption goes with the last one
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
