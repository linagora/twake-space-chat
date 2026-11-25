import { useRef, type RefObject, type ReactElement } from 'react'

import { LinearProgress } from '@linagora/twake-mui'

import { type DriveLink } from '@/application/ports/DrivePicker'
import { LiveStatus } from '@/ds/LiveStatus/LiveStatus'

import { useGifsOff } from './RoomGifsSection'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { useAttachmentSender } from './useAttachmentSender'
import { useDrivePicker } from './useDrivePicker'
import { useGifPicker } from './useGifPicker'
import { useI18n } from './useI18n'

/**
 * What goes up from a conversation, in the room or a thread: files (picked,
 * dropped, pasted or from Drive) and GIFs, with the progress bar they share.
 * The pane renders `attachments.outgoing` in its timeline, `progress` under
 * it and `dialogs` anywhere; `attach` is for a drop zone.
 */
export function useConversationUploads({
  roomId,
  threadId,
  report,
  isReady,
  reply,
  onSending
}: {
  roomId: string
  threadId: string | null
  report: (problem: string | null) => void
  /** The conversation is loaded: back from the SSO, Drive can take files. */
  isReady: boolean
  /** The message being answered: the next file or GIF answers it too. */
  reply?: { id: string | null; clear: () => void }
  /** Files are about to go out. */
  onSending?: () => void
}): {
  attachments: ReturnType<typeof useAttachmentSender>
  gif: ReturnType<typeof useGifPicker>
  drive: ReturnType<typeof useDrivePicker>
  attach: (files: readonly File[]) => void
  /** Filled by the composer: where the focus goes when the file dialog closes. */
  composerFocus: RefObject<(() => void) | null>
  progress: ReactElement
  dialogs: ReactElement
} {
  const { t } = useI18n()
  const composerFocus = useRef<(() => void) | null>(null)
  const attachments = useAttachmentSender(
    roomId,
    threadId,
    report,
    reply,
    composerFocus
  )
  const gif = useGifPicker(roomId, threadId, report, reply)
  const gifsOff = useGifsOff(roomId)
  const attach = (files: readonly File[]): void => {
    const allowed = allowedFiles(files, gifsOff)
    if (allowed.length > 0) {
      onSending?.()
      attachments.send(allowed)
    }
    // After the send, which clears the problem shown
    if (allowed.length < files.length) report(t('info.gifs.off'))
  }
  const sendLinks = useSendLinks({ roomId, threadId, report, reply, onSending })
  const drive = useDrivePicker(
    roomId,
    (files, shortcuts) => {
      attach(files)
      // After the send, which clears the problem shown
      if (shortcuts > 0) report(t('drive.shortcuts'))
    },
    sendLinks,
    isReady
  )
  // A file or a GIF going out: they share the progress bar
  const upload = attachments.isSending
    ? attachments
    : gif.isSending
      ? gif
      : null
  return {
    attachments,
    gif,
    drive,
    attach,
    composerFocus,
    progress: (
      <UploadProgress upload={upload} hasOwnProgress={!!attachments.outgoing} />
    ),
    dialogs: (
      <>
        {attachments.viewer}
        {drive.dialog}
      </>
    )
  }
}

/** A room with its GIFs off (D146) refuses a GIF file too. */
function allowedFiles(files: readonly File[], gifsOff: boolean): File[] {
  return gifsOff ? files.filter(file => file.type !== 'image/gif') : [...files]
}

/** The public links of Drive (D200): a link per line. */
function linksText(links: readonly DriveLink[]): string {
  return (
    links
      // A « ] » would end the label: the Markdown of the app has no escape
      .map(link => `[${link.name.replace(/[[\]]/g, '')}](${link.url})`)
      .join('\n')
  )
}

/** Sends the Drive links as one message, in the room or the thread. */
function useSendLinks({
  roomId,
  threadId,
  report,
  reply,
  onSending
}: {
  roomId: string
  threadId: string | null
  report: (problem: string | null) => void
  reply?: { id: string | null; clear: () => void }
  onSending?: () => void
}): (links: readonly DriveLink[]) => void {
  const { t } = useI18n()
  const { app } = useChatApp()
  return links => {
    const text = linksText(links)
    onSending?.()
    const replyToId = reply?.id ?? null
    const sent = threadId
      ? // No reply in progress: the options stay the bare input
        app.threads.replyInThread(roomId, threadId, text, {
          input: 'pointer',
          ...(replyToId ? { replyToId } : {})
        })
      : app.messages.sendMessage(roomId, text, { input: 'pointer', replyToId })
    void sent.then(result => {
      if (result.ok) reply?.clear()
      else
        report(t('chat.sendFailed', { reason: describeError(t, result.error) }))
      return result
    })
  }
}

/** The live region and the bar of the file or GIF going out. */
function UploadProgress({
  upload,
  hasOwnProgress
}: {
  upload: { progress: number | null } | null
  /** An image shows its own progress, on itself. */
  hasOwnProgress: boolean
}): ReactElement {
  const { t } = useI18n()
  return (
    <>
      {/* Said when a file starts going out (WCAG 4.1.3) */}
      <LiveStatus text={upload ? t('chat.sendingFile') : ''} />
      {upload && !hasOwnProgress ? (
        <LinearProgress
          variant={upload.progress === null ? 'indeterminate' : 'determinate'}
          value={upload.progress ?? undefined}
          aria-label={t('chat.sendingFile')}
          data-testid="upload-progress"
        />
      ) : null}
    </>
  )
}
