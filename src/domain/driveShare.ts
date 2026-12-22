export interface DriveShareLink {
  stackUrl: string
  sharecode: string
  href: string
}

const MAX_DRIVE_CARDS = 3

const WEB_LINK = /https?:\/\/[^\s<>()]+/g
const TRAILING_PUNCTUATION = /[.,;:!?'"\]]+$/
const SHARE_PATH = /^\/(?:public|preview)$/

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

export function fileTypeLabel(name: string): string | null {
  const dot = name.lastIndexOf('.')
  return dot > 0 && dot < name.length - 1
    ? name.slice(dot + 1).toUpperCase()
    : null
}

export function fileFamilyOf(mime: string | null, name: string): FileFamily {
  const byMime = MIME_FAMILY.find(([pattern]) => pattern.test(mime ?? ''))
  return (
    byMime?.[1] ??
    EXTENSION_FAMILY[fileTypeLabel(name)?.toLowerCase() ?? ''] ??
    'other'
  )
}
