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
// The document itself: nothing after its id but a slash, a query or a fragment
const DOCUMENT_ID = new RegExp(`^${ID}/?(?:[?#].*)?$`, 'i')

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
  // Nothing another author wrote may load from a server when the document
  // opens: an image becomes a link, a tag is written as text, in code too
  // (markdown splits code by blocks, which no pattern follows)
  const body = text.replace(/!\[/g, '[').replace(/<(?=[A-Za-z/!?])/g, '\\<')
  // A code block left open would take the link back as code
  const fence = openFenceOf(body)
  return {
    title: docsTitleOf(text),
    content: `${body}${fence ? `\n${fence}` : ''}\n\n[${label}](${target})`
  }
}

/**
 * The fence that closes a code block `markdown` leaves open at its end, with
 * the indent of its opening, empty when it leaves none. Indented as its
 * opening, it closes a block in a list item without leaving the list, and a
 * block of the top level all the same.
 */
function openFenceOf(markdown: string): string {
  return markdown.split(/\r\n|\r|\n/).reduce(afterLine, '')
}

/** The fence left open after `line`, given the one open before it. */
function afterLine(open: string, line: string): string {
  // The rest takes any character: it cannot fail, so the marks are read once
  const fence = /^( {0,3})(`{3,}|~{3,})([\s\S]*)/.exec(line)
  if (!fence) return open
  const [, indent = '', marks = '', rest = ''] = fence
  if (open === '') {
    // A backtick in the info of a backtick fence makes it no fence
    return marks.startsWith('`') && rest.includes('`') ? '' : indent + marks
  }
  return closes(open.trimStart(), marks, rest) ? '' : open
}

/** Whether a fence of `marks`, then `rest`, closes the block `opened` began. */
function closes(opened: string, marks: string, rest: string): boolean {
  return (
    marks.startsWith(opened.charAt(0)) &&
    marks.length >= opened.length &&
    /^[ \t]*$/.test(rest)
  )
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
