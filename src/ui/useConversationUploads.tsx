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
  draft,
  reply,
  onSending
}: {
  roomId: string
  threadId: string | null
  report: (problem: string | null) => void
  /** The conversation is loaded: back from the SSO, Drive can take files. */
  isReady: boolean
  /** The composer of the conversation, whose text starts the caption. */
  draft: { key: string; clear: () => void }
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
  const { app } = useChatApp()
  const composerFocus = useRef<(() => void) | null>(null)
  const attachments = useAttachmentSender(
    roomId,
    threadId,
    report,
    draft,
    reply,
    composerFocus
  )
  const gif = useGifPicker(roomId, threadId, report, reply)
  const gifsOff = useGifsOff(roomId)
  const attach = (files: readonly File[]): void => {
    // A room with its GIFs off (D146) refuses a GIF file too
    const allowed = gifsOff
      ? files.filter(file => file.type !== 'image/gif')
      : files
    if (allowed.length > 0) {
      onSending?.()
      attachments.send(allowed)
    }
    // After the send, which clears the problem shown
    if (allowed.length < files.length) report(t('info.gifs.off'))
  }
  // The public links of Drive (D200): one message, a link per line
  const sendLinks = (links: readonly DriveLink[]): void => {
    const text = links
      // A « ] » would end the label: the Markdown of the app has no escape
      .map(link => `[${link.name.replace(/[[\]]/g, '')}](${link.url})`)
      .join('\n')
    onSending?.()
    const sent = threadId
      ? app.threads.replyInThread(roomId, threadId, text, { input: 'pointer' })
      : app.messages.sendMessage(roomId, text, {
          input: 'pointer',
          replyToId: reply?.id ?? null
        })
    void sent.then(result => {
      if (result.ok) reply?.clear()
      else
        report(t('chat.sendFailed', { reason: describeError(t, result.error) }))
      return result
    })
  }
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
      <>
        {/* Said when a file starts going out (WCAG 4.1.3) */}
        <LiveStatus text={upload ? t('chat.sendingFile') : ''} />
        {/* An image shows its own progress, on itself */}
        {upload && !attachments.outgoing ? (
          <LinearProgress
            variant={upload.progress === null ? 'indeterminate' : 'determinate'}
            value={upload.progress ?? undefined}
            aria-label={t('chat.sendingFile')}
            data-testid="upload-progress"
          />
        ) : null}
      </>
    ),
    dialogs: (
      <>
        {attachments.dialog}
        {drive.dialog}
      </>
    )
  }
}
