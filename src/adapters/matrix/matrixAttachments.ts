import {
  Attachment as WasmAttachment,
  EncryptedAttachment
} from '@matrix-org/matrix-sdk-crypto-wasm'
import { type MatrixClient, type MatrixEvent } from 'matrix-js-sdk'

import {
  computeAttachmentKind,
  inferMimeType,
  MAX_WAVEFORM_VALUE,
  type Attachment,
  type AttachmentUpload,
  type UploadProgress
} from '@/domain/attachment'
import { AUDIO_KEY, BATCH_KEY, VOICE_KEY } from '@/domain/extensions'
import { isRecord } from '@/domain/json'
import { keepPresentMentions, type Mention } from '@/domain/mention'
import { stripBidi } from '@/domain/text'

import {
  buildTextContent,
  mentionRepliedAuthor,
  mentionsOfContent
} from './mentionContent'
import { quietLogger } from './quietLogger'
import { readBody } from './readBody'
import { sendFailureReason } from './sendFailureReason'

const ATTACHMENT_TYPES = ['m.image', 'm.video', 'm.audio', 'm.file']
const UNKNOWN_MIME_TYPE = 'application/octet-stream'

interface EncryptedFile extends Record<string, unknown> {
  url: string
}

/** The `file` of an encrypted attachment, or null. */
function readEncryptedFile(
  content: Record<string, unknown>
): EncryptedFile | null {
  const { file } = content
  return isRecord(file) && typeof file.url === 'string'
    ? (file as EncryptedFile)
    : null
}

/** The still of a video: its `thumbnail_file` (encrypted) or `thumbnail_url`. */
function readThumbnail(
  info: Record<string, unknown>
): { url: string; file: EncryptedFile | null } | null {
  const { thumbnail_file: file, thumbnail_url: url } = info
  if (isRecord(file) && typeof file.url === 'string') {
    return { url: file.url, file: file as EncryptedFile }
  }
  return typeof url === 'string' ? { url, file: null } : null
}

/** Least long edge of a thumbnail that stays sharp in the 320 px box. */
const MIN_IMAGE_THUMBNAIL_EDGE = 600

/** Whether the message has a still worth showing in place of its file. */
function hasUsableThumbnail(
  msgtype: unknown,
  info: Record<string, unknown>
): boolean {
  if (readThumbnail(info) === null) return false
  if (msgtype === 'm.video') return true
  if (msgtype !== 'm.image') return false
  // A tiny thumbnail of another client would show blurred in the 320 px box.
  const size = info.thumbnail_info
  return (
    isRecord(size) &&
    typeof size.w === 'number' &&
    typeof size.h === 'number' &&
    Math.max(size.w, size.h) >= MIN_IMAGE_THUMBNAIL_EDGE
  )
}

/** Whether the message points at its file: `url`, or `file` when encrypted. */
export function hasMediaFile(content: Record<string, unknown>): boolean {
  return typeof content.url === 'string' || readEncryptedFile(content) !== null
}

/** The attachment a message carries, null for any other message. */
export function readAttachment(event: MatrixEvent): Attachment | null {
  const content = event.getContent()
  const msgtype: unknown = content.msgtype
  if (typeof msgtype !== 'string' || !ATTACHMENT_TYPES.includes(msgtype)) {
    return null
  }
  const info: unknown = content.info
  const filename: unknown = content.filename
  const body: unknown = content.body
  const name =
    typeof filename === 'string'
      ? filename
      : typeof body === 'string' && body !== ''
        ? body
        : // The Twake Flutter client sends an empty body without a caption
          msgtype.slice('m.'.length)
  const mimeType = inferMimeType(
    name,
    isRecord(info) && typeof info.mimetype === 'string'
      ? info.mimetype
      : UNKNOWN_MIME_TYPE
  )
  return {
    kind: computeAttachmentKind(mimeType),
    name: stripBidi(name),
    mimeType,
    size: isRecord(info) && typeof info.size === 'number' ? info.size : null,
    isEncrypted: readEncryptedFile(content) !== null,
    dimensions:
      isRecord(info) && typeof info.w === 'number' && typeof info.h === 'number'
        ? { width: info.w, height: info.h }
        : null,
    duration:
      isRecord(info) && typeof info.duration === 'number'
        ? info.duration
        : null,
    ...(isRecord(info) && hasUsableThumbnail(msgtype, info)
      ? { hasThumbnail: true }
      : {}),
    ...(msgtype === 'm.audio' && isRecord(content[VOICE_KEY])
      ? { voice: { waveform: readWaveform(content[AUDIO_KEY]) } }
      : {}),
    ...(typeof content[BATCH_KEY] === 'string'
      ? { batch: content[BATCH_KEY] }
      : {})
  }
}

/** The waveform of MSC1767 audio: integers from 0 to 1024, else none. */
function readWaveform(audio: unknown): number[] {
  const waveform = isRecord(audio) ? audio.waveform : null
  return Array.isArray(waveform)
    ? waveform.filter(
        (value): value is number =>
          typeof value === 'number' && value >= 0 && value <= MAX_WAVEFORM_VALUE
      )
    : []
}

/** The caption of an attachment message: its body when it is not the name. */
export function readCaption(
  event: MatrixEvent,
  attachment: Attachment
): string {
  const body = readBody(event)
  return body !== attachment.name ? body : ''
}

/**
 * The `m.new_content` of an edit of the caption: the content of the message
 * with its new caption. Without a caption the body is the name again. The
 * names still in the caption stay mentions: those of the message and those
 * picked while editing.
 */
export function buildCaptionEdit(
  content: Record<string, unknown>,
  caption: string,
  picked: readonly Mention[] = []
): Record<string, unknown> {
  const {
    body,
    filename,
    format: _format,
    formatted_body: _formatted,
    'm.mentions': _mentions,
    'm.relates_to': _relatesTo,
    'm.new_content': _newContent,
    ...kept
  } = content
  const name =
    typeof filename === 'string'
      ? filename
      : typeof body === 'string'
        ? body
        : ''
  if (!caption) return { ...kept, body: name }
  const mentions = keepPresentMentions(caption, [
    ...picked,
    ...mentionsOfContent(content)
  ])
  const {
    body: _caption,
    msgtype: _type,
    ...mentioned
  } = buildTextContent(caption, mentions)
  return { ...kept, ...mentioned, body: caption, filename: name }
}

// ponytail: one ceiling for the whole body, a file that takes longer than this
// to arrive is given up; a per-chunk idle timeout if that bites
const DOWNLOAD_TIMEOUT_MS = 5 * 60_000

/**
 * Authenticated media: the access token goes in a header, so an <img> cannot
 * load it by itself. Null when the client has no HTTP URL for it; the caller
 * decides what a failed answer means. `size` asks for a cropped thumbnail.
 */
export async function fetchAuthenticatedMedia(
  client: MatrixClient,
  mxcUrl: string,
  size?: number,
  method: 'crop' | 'scale' = 'crop'
): Promise<Response | null> {
  const url = client.mxcUrlToHttp(
    mxcUrl,
    size,
    size,
    size === undefined ? undefined : method,
    false,
    true,
    true
  )
  if (!url) return null
  return fetch(url, {
    headers: { Authorization: `Bearer ${client.getAccessToken() ?? ''}` },
    signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS)
  })
}

/**
 * The media URL of the file of an unencrypted message, which the browser
 * can stream once a service worker adds the token. Null for an encrypted
 * file (decrypted here) or a message without one. With `thumbnail`, the one
 * the sender uploaded (`info.thumbnail_url`), never the file.
 */
export function attachmentStreamUrl(
  client: MatrixClient,
  event: MatrixEvent,
  thumbnail = false
): string | null {
  const content = event.getContent()
  const still =
    thumbnail && isRecord(content.info) ? readThumbnail(content.info) : null
  if (thumbnail && (!still || still.file)) return null
  const url: unknown = still ? still.url : content.url
  if (typeof url !== 'string' || readEncryptedFile(content)) {
    return null
  }
  return client.mxcUrlToHttp(
    url,
    undefined,
    undefined,
    undefined,
    false,
    true,
    true
  )
}

/** The message of an attachment without its file: type, name or caption, info. */
function buildContent(file: AttachmentUpload): Record<string, unknown> {
  const info = {
    mimetype: file.mimeType,
    size: file.data.length,
    ...(file.dimensions && {
      w: file.dimensions.width,
      h: file.dimensions.height
    }),
    ...(file.duration !== null &&
      file.duration !== undefined && { duration: file.duration })
  }
  // With a caption the body is the caption and the name moves to `filename`
  // (Matrix 1.10); without one the body is the name, as before
  const text = {
    ...(file.caption
      ? { body: file.caption, filename: file.name }
      : { body: file.name }),
    ...(file.voice && {
      [VOICE_KEY]: {},
      [AUDIO_KEY]: {
        duration: file.duration ?? 0,
        waveform: file.voice.waveform
      }
    })
  }
  // Mentions in the caption: the same content as a text message
  const mentions = file.captionMentions ?? []
  const {
    body: _body,
    msgtype: _msgtype,
    ...mentioned
  } = file.caption
    ? buildTextContent(file.caption, mentions)
    : ({} as Record<string, unknown>)
  return {
    msgtype: `m.${computeAttachmentKind(file.mimeType)}`,
    // Always there, so that no server guesses mentions from the name
    'm.mentions': {},
    ...mentioned,
    ...text,
    ...(file.batch && { [BATCH_KEY]: file.batch }),
    info
  }
}

/**
 * Uploads the file and sends it as a message. In an encrypted room the file is
 * encrypted before the upload: the server must never see it, and an
 * attachment in clear text in such a room would be the same fault as a text.
 */
export async function sendAttachment(
  client: MatrixClient,
  roomId: string,
  file: AttachmentUpload,
  isRoomEncrypted: boolean,
  threadId: string | null = null,
  replyToId: string | null = null,
  onProgress?: (progress: UploadProgress) => void,
  /** Aborts the upload; the message is not sent. */
  abortController?: AbortController
): Promise<void> {
  await sendUploadedContent(
    client,
    roomId,
    await uploadAttachment(
      client,
      file,
      isRoomEncrypted,
      onProgress,
      abortController
    ),
    threadId,
    replyToId
  )
}

/** Sends the message `uploadAttachment` built, answering `replyToId` when given. */
export async function sendUploadedContent(
  client: MatrixClient,
  roomId: string,
  content: Readonly<Record<string, unknown>>,
  threadId: string | null,
  replyToId: string | null
): Promise<void> {
  await client.sendMessage(roomId, threadId, {
    ...mentionRepliedAuthor(
      content,
      replyToId &&
        client.getRoom(roomId)?.findEventById(replyToId)?.getSender(),
      client.getUserId()
    ),
    ...(replyToId
      ? { 'm.relates_to': { 'm.in_reply_to': { event_id: replyToId } } }
      : {})
  } as never)
}

/**
 * Uploads the file, encrypted in an encrypted room, and gives the message
 * that carries it, without its reply: plain JSON (`url` or the EncryptedFile
 * `file`, and those of the thumbnail), sent later by `sendUploadedContent`.
 */
export async function uploadAttachment(
  client: MatrixClient,
  file: AttachmentUpload,
  isRoomEncrypted: boolean,
  onProgress?: (progress: UploadProgress) => void,
  /** Aborts the upload: it throws, even when the bytes are up. */
  abortController?: AbortController
): Promise<Record<string, unknown>> {
  const base = buildContent(file)
  // The server counts the bytes it receives: of the encrypted file in an
  // encrypted room, a few more than the file itself
  const progressHandler = (progress: UploadProgress): void => {
    onProgress?.(progress)
  }

  // The thumbnail and the file go up together, in the clear or encrypted
  // alike: the message waits for one upload, not two in a row (D513)
  // Both settle first: one failing never leaves the other going up unseen,
  // its progress written over that of the next file. The thumbnail is
  // optional: without it the message goes, as Element does
  const [thumbnailResult, fileResult] = await Promise.allSettled([
    file.thumbnail
      ? uploadBytes(
          client,
          file.thumbnail.data,
          'image/jpeg',
          'thumbnail.jpg',
          isRoomEncrypted,
          { abortController }
        )
      : null,
    uploadBytes(client, file.data, file.mimeType, file.name, isRoomEncrypted, {
      progressHandler,
      abortController
    })
  ])
  // Stopped: never send, even when the file landed before the stop
  abortController?.signal.throwIfAborted()
  if (fileResult.status === 'rejected') {
    // Only the upload is reported here: the SDK reports the event itself. A
    // lost connection is no bug: a warning, with no error object
    if (sendFailureReason(fileResult.reason) === 'connection_failed') {
      quietLogger.warn('Error sending attachment: connection lost')
    } else {
      quietLogger.error('Error sending attachment', fileResult.reason)
    }
    throw fileResult.reason
  }
  return {
    ...base,
    info: {
      ...(base.info as object),
      ...thumbnailInfo(
        file.thumbnail,
        thumbnailResult.status === 'fulfilled' ? thumbnailResult.value : null
      )
    },
    ...fileResult.value
  }
}

/** The `info` keys of a thumbnail that went up; none when it did not. */
function thumbnailInfo(
  thumbnail: AttachmentUpload['thumbnail'],
  uploaded: { url?: string; file?: Record<string, unknown> } | null
): Record<string, unknown> {
  if (!thumbnail || !uploaded) return {}
  return {
    thumbnail_info: {
      mimetype: 'image/jpeg',
      size: thumbnail.data.length,
      w: thumbnail.width,
      h: thumbnail.height
    },
    ...(uploaded.url !== undefined && { thumbnail_url: uploaded.url }),
    ...(uploaded.file !== undefined && { thumbnail_file: uploaded.file })
  }
}

/**
 * Uploads bytes; the result is the `url` of the clear message, or the `file`
 * (EncryptedFile) of an encrypted room, whose bytes are encrypted first.
 */
async function uploadBytes(
  client: MatrixClient,
  data: Uint8Array,
  mimeType: string,
  name: string,
  isRoomEncrypted: boolean,
  options: {
    progressHandler?: (progress: UploadProgress) => void
    abortController?: AbortController
  }
): Promise<{ url?: string; file?: Record<string, unknown> }> {
  if (!isRoomEncrypted) {
    const { content_uri: url } = await client.uploadContent(
      new Blob([new Uint8Array(data)]),
      { type: mimeType, name, ...options }
    )
    return { url }
  }
  const encrypted = WasmAttachment.encrypt(data)
  const { content_uri: url } = await client.uploadContent(
    new Blob([new Uint8Array(encrypted.encryptedData)]),
    { type: UNKNOWN_MIME_TYPE, includeFilename: false, ...options }
  )
  if (encrypted.mediaEncryptionInfo === undefined) {
    throw new Error('The attachment has no encryption info')
  }
  const mediaInfo: unknown = JSON.parse(encrypted.mediaEncryptionInfo)
  return { file: { ...(isRecord(mediaInfo) ? mediaInfo : {}), url } }
}

/**
 * The bytes of the file of a message, decrypted when it is encrypted; with
 * `thumbnail`, those of the still of a video or an image.
 */
export async function downloadAttachment(
  client: MatrixClient,
  event: MatrixEvent,
  thumbnail = false
): Promise<Uint8Array | null> {
  const content = event.getContent()
  const still = thumbnail
    ? isRecord(content.info)
      ? readThumbnail(content.info)
      : null
    : undefined
  if (still === null) return null
  const encryptedFile = still ? still.file : readEncryptedFile(content)
  const plainUrl: unknown = still ? still.url : content.url
  const mxcUrl = encryptedFile?.url ?? plainUrl
  if (typeof mxcUrl !== 'string') return null

  const response = await fetchAuthenticatedMedia(client, mxcUrl)
  if (!response) return null
  if (!response.ok)
    throw new Error(`Download failed: ${String(response.status)}`)
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (!encryptedFile) return bytes

  return WasmAttachment.decrypt(
    new EncryptedAttachment(bytes, JSON.stringify(encryptedFile))
  )
}
