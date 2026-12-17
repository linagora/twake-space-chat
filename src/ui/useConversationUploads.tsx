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
  isReady: boolean
  reply?: { id: string | null; clear: () => void }
  onSending?: () => void
}): {
  attachments: ReturnType<typeof useAttachmentSender>
  gif: ReturnType<typeof useGifPicker>
  drive: ReturnType<typeof useDrivePicker>
  attach: (files: readonly File[]) => void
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
    if (allowed.length < files.length) report(t('info.gifs.off'))
  }
  const sendLinks = useSendLinks({ roomId, threadId, report, reply, onSending })
  const drive = useDrivePicker(
    roomId,
    (files, shortcuts) => {
      attach(files)
      if (shortcuts > 0) report(t('drive.shortcuts'))
    },
    sendLinks,
    isReady
  )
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

function allowedFiles(files: readonly File[], gifsOff: boolean): File[] {
  return gifsOff ? files.filter(file => file.type !== 'image/gif') : [...files]
}

function linksText(links: readonly DriveLink[]): string {
  return (
    links
      // A « ] » would end the label: the Markdown of the app has no escape
      .map(link => `[${link.name.replace(/[[\]]/g, '')}](${link.url})`)
      .join('\n')
  )
}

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
      ? app.threads.replyInThread(roomId, threadId, text, {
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

function UploadProgress({
  upload,
  hasOwnProgress
}: {
  upload: { progress: number | null } | null
  hasOwnProgress: boolean
}): ReactElement {
  const { t } = useI18n()
  return (
    <>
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
