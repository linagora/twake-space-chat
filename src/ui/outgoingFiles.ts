import { type Mention } from '@/domain/mention'

import { describeError } from './describeError'
import { formatFileSize } from './format'
import { type MediaInfo } from './mediaInfo'
import { type Translate } from './useI18n'

/** A file the user picked and has not confirmed yet. */
export interface StagedFile {
  /** Names its tile in the composer. */
  id: string
  file: File
  /** Of an image or a video, to show it in the composer and while it goes up. */
  previewUrl: string | null
  /** Read as soon as it is picked: its bubble has its size from the start. */
  info: Promise<MediaInfo>
}

/** A file confirmed, shown in the timeline until its message arrives. */
export interface OutgoingFile {
  /** Names its upload, to stop it. */
  id: string
  item: StagedFile
  dimensions: MediaInfo['dimensions']
  isFailed: boolean
  send: {
    caption: string
    mentions: Mention[]
    replyToId: string | null
    /** Shared by the files confirmed together: they make one album (#567). */
    batch: string
  }
}

/** Frees the object URL of a preview. */
export function release(staged: StagedFile): void {
  if (staged.previewUrl) URL.revokeObjectURL(staged.previewUrl)
}

const FINAL_ERRORS = new Set<string | undefined>([
  'cancelled',
  'too_large',
  'empty_file'
])

/** Sent, stopped, or refused whatever is tried again: the bubble goes. */
export function isFinal(result: { ok: boolean; error?: string }): boolean {
  return result.ok || FINAL_ERRORS.has(result.error)
}

/** The words of a failed upload. */
export function problemOf(
  t: Translate,
  error: string | undefined,
  name: string,
  lang: string,
  maxSize: number | null = null
): string {
  if (error === 'too_large')
    return maxSize === null
      ? t('chat.tooLargeNoLimit', { name })
      : t('chat.tooLarge', { name, limit: formatFileSize(maxSize, lang) })
  if (error === 'room_not_ready') return t('chat.notReady')
  return t('chat.sendFailed', { reason: describeError(t, error) })
}
