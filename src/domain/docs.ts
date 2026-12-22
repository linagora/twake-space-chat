export interface DocsDraft {
  title: string
  content: string
}

export interface CreatedDoc {
  id: string
  url: string
}

export const TITLE_MAX_LENGTH = 80

const ID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const DOCUMENT_ID = new RegExp(`^${ID}(?:[/?#]|$)`, 'i')

export function docsTitleOf(text: string): string {
  const line =
    text
      .split(/\r\n|\r|\n/)
      .map(each => each.trim())
      .find(each => each !== '') ?? ''
  if (line.length <= TITLE_MAX_LENGTH) return line
  const cut = line
    .slice(0, TITLE_MAX_LENGTH - 1)
    // Never half of an emoji (a lone surrogate)
    .replace(/[\uD800-\uDBFF]$/, '')
  return `${cut.trimEnd()}…`
}

export function docsDraftOf({
  text,
  link,
  label
}: {
  text: string
  link: string
  label: string
}): DocsDraft {
  // A parenthesis would end the markdown link early
  const target = link.replace(/\(/g, '%28').replace(/\)/g, '%29')
  return {
    title: docsTitleOf(text),
    content: `${text}\n\n[${label}](${target})`
  }
}

export function isDocsLink(href: string, docsUrl: string | null): boolean {
  const base = docsUrl === null ? null : `${docsUrl}/docs/`
  return base !== null && href.startsWith(base)
    ? DOCUMENT_ID.test(href.slice(base.length))
    : false
}

export function readCreatedDoc(
  result: unknown,
  docsUrl: string | null
): CreatedDoc | null {
  if (typeof result !== 'object' || result === null) return null
  const { id, url } = result as Record<string, unknown>
  return typeof id === 'string' &&
    typeof url === 'string' &&
    isDocsLink(url, docsUrl)
    ? { id, url }
    : null
}
