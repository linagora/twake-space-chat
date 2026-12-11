// « Create a document » from a message and the links to Twake Docs: what the
// intent CREATE opens with, what it gives back, and which links open the
// intent OPEN.

/** What the intent CREATE of Twake Docs makes a document of. */
export interface DocsDraft {
  title: string
  /** Markdown. */
  content: string
}

/** A document made by Twake Docs: its id and its address on Docs. */
export interface CreatedDoc {
  id: string
  url: string
}

export const TITLE_MAX_LENGTH = 80

const ID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const DOCUMENT_ID = new RegExp(`^${ID}(?:[/?#]|$)`, 'i')

/**
 * The title of a document made from `text`: its first line that holds
 * something, 80 characters at most.
 */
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

/**
 * The draft of a document made from `text`: its title is the first line, its
 * content the text then a link back to the message, `label` its name.
 *
 * Used by: useDocs.
 */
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

/**
 * Whether `href` is the link to a document of Twake Docs served at
 * `docsUrl`: `<docsUrl>/docs/<uuid>`. Null `docsUrl`: none is.
 */
export function isDocsLink(href: string, docsUrl: string | null): boolean {
  const base = docsUrl === null ? null : `${docsUrl}/docs/`
  return base !== null && href.startsWith(base)
    ? DOCUMENT_ID.test(href.slice(base.length))
    : false
}

/**
 * The result of the intent CREATE of Twake Docs, read as untrusted: the
 * document made, or null for anything else (closed without a document) and
 * for an address that is not a document of Twake Docs.
 */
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
