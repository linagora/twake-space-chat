import { type Mention } from '@/domain/mention'

import { describeError } from './describeError'
import { formatFileSize } from './format'
import { type MediaInfo } from './mediaInfo'
import { type Translate } from './useI18n'

export interface StagedFile {
  id: string
  file: File
  previewUrl: string | null
  info: Promise<MediaInfo>
}

export interface OutgoingFile {
  id: string
  item: StagedFile
  dimensions: MediaInfo['dimensions']
  isFailed: boolean
  send: {
    caption: string
    mentions: Mention[]
    replyToId: string | null
    batch: string
  }
}

export function release(staged: StagedFile): void {
  if (staged.previewUrl) URL.revokeObjectURL(staged.previewUrl)
}

const FINAL_ERRORS = new Set<string | undefined>([
  'cancelled',
  'too_large',
  'empty_file'
])

export function isFinal(result: { ok: boolean; error?: string }): boolean {
  return result.ok || FINAL_ERRORS.has(result.error)
}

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
