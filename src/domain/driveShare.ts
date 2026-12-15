/** A link to a public share of Twake Drive, in a message. */
export interface DriveShareLink {
  /** The stack that serves the share: the host of the link without `-drive`. */
  stackUrl: string
  sharecode: string
  /** The link as written, which the card opens. */
  href: string
}

/** A message shows no more cards than this: it is written by anyone. */
const MAX_DRIVE_CARDS = 3

const WEB_LINK = /https?:\/\/[^\s<>()]+/g
// The end of a sentence is no part of a link
const TRAILING_PUNCTUATION = /[.,;:!?'"\]]+$/
const SHARE_PATH = /^\/(?:public|preview)$/

/** The domain of Drive: the host of its template without the first label. */
function driveDomainOf(driveUrlTemplate: string): string | null {
  const [, ...domain] = driveUrlTemplate
    ? new URL(driveUrlTemplate.replace(/\{[^}]*\}/g, 'x')).hostname.split('.')
    : []
  return domain.length ? domain.join('.') : null
}

function shareOfLink(href: string, domain: string): DriveShareLink | null {
  try {
    const url = new URL(href)
    const [label, ...rest] = url.hostname.split('.')
    const stack = label?.endsWith('-drive') ? label.slice(0, -6) : ''
    const sharecode = url.searchParams.get('sharecode')
    return url.protocol.startsWith('http') &&
      rest.join('.') === domain &&
      stack &&
      sharecode &&
      SHARE_PATH.test(url.pathname)
      ? { stackUrl: `${url.protocol}//${stack}.${domain}`, sharecode, href }
      : null
  } catch {
    return null
  }
}

/**
 * The Drive shares a text links to, in the order of the text, once each,
 * three at most. The text is written by anyone: only a link on the domain of
 * `driveUrlTemplate` counts, so that no other site is ever asked.
 *
 * Used by: the cards of Drive files under a message.
 */
export function driveShareLinksOf(
  text: string,
  driveUrlTemplate: string
): DriveShareLink[] {
  const domain = driveDomainOf(driveUrlTemplate)
  if (!domain) return []
  const seen = new Set<string>()
  const found: DriveShareLink[] = []
  for (const [written] of text.matchAll(WEB_LINK)) {
    const link = shareOfLink(written.replace(TRAILING_PUNCTUATION, ''), domain)
    const id = link && `${link.stackUrl} ${link.sharecode}`
    if (link && id && !seen.has(id)) {
      seen.add(id)
      found.push(link)
    }
  }
  return found.slice(0, MAX_DRIVE_CARDS)
}

export type FileFamily =
  | 'archive'
  | 'pdf'
  | 'image'
  | 'video'
  | 'audio'
  | 'sheet'
  | 'slide'
  | 'text'
  | 'other'

const EXTENSION_FAMILY: Record<string, FileFamily> = {
  zip: 'archive',
  rar: 'archive',
  '7z': 'archive',
  tar: 'archive',
  gz: 'archive',
  pdf: 'pdf',
  xls: 'sheet',
  xlsx: 'sheet',
  ods: 'sheet',
  csv: 'sheet',
  ppt: 'slide',
  pptx: 'slide',
  odp: 'slide',
  doc: 'text',
  docx: 'text',
  odt: 'text',
  txt: 'text',
  md: 'text'
}

const MIME_FAMILY: [RegExp, FileFamily][] = [
  [/zip|rar|7z|tar|gzip/, 'archive'],
  [/pdf/, 'pdf'],
  [/^image\//, 'image'],
  [/^video\//, 'video'],
  [/^audio\//, 'audio'],
  [/spreadsheet|excel|csv/, 'sheet'],
  [/presentation|powerpoint/, 'slide'],
  [/wordprocessing|msword|^text\//, 'text']
]

/** The upper-case extension of a name (`ZIP`), or null without one. */
export function fileTypeLabel(name: string): string | null {
  const dot = name.lastIndexOf('.')
  return dot > 0 && dot < name.length - 1
    ? name.slice(dot + 1).toUpperCase()
    : null
}

/** The kind of a file, for its icon: by MIME type, else by extension. */
export function fileFamilyOf(mime: string | null, name: string): FileFamily {
  const byMime = MIME_FAMILY.find(([pattern]) => pattern.test(mime ?? ''))
  return (
    byMime?.[1] ??
    EXTENSION_FAMILY[fileTypeLabel(name)?.toLowerCase() ?? ''] ??
    'other'
  )
}
