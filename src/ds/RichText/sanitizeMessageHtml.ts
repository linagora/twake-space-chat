// The HTML of a message comes from other users: sanitised with a short list
// of allowed tags before it is rendered.
import DOMPurify from 'dompurify'

import { bareLink } from './linkPill'
import { splitLinks, type TextPart } from './linkify'

const ALLOWED_TAGS = [
  'a',
  'b',
  'blockquote',
  'br',
  'caption',
  'code',
  'del',
  'em',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'hr',
  'i',
  'li',
  'ol',
  'p',
  'pre',
  's',
  'span',
  'strong',
  'sub',
  'sup',
  'table',
  'tbody',
  'td',
  'th',
  'thead',
  'tr',
  'u',
  'ul'
]
// `start` of an `ol` (Matrix spec): a list typed from 5 stays at 5
const ALLOWED_ATTR = ['href', 'start']
const MESSAGE_LINK = 'message-link'
const MESSAGE_EMAIL = 'message-email'

/**
 * A web link opens outside the app in a new tab, without handing it to the
 * target; a mailto: link opens no tab (one in a new tab leaves a blank tab
 * behind). Each under one static test id: the analytics name a click by it,
 * never by the href the sender wrote (D651).
 */
function markLink(a: Element): void {
  const isEmail = (a.getAttribute('href') ?? '').startsWith('mailto:')
  if (!isEmail) a.setAttribute('target', '_blank')
  a.setAttribute('rel', 'noreferrer noopener')
  a.setAttribute('data-testid', isEmail ? MESSAGE_EMAIL : MESSAGE_LINK)
}

// The links of the sender are marked as those of the text. A spoiler
// (`data-mx-spoiler`) is hidden until clicked or reached by the keyboard
DOMPurify.addHook('afterSanitizeAttributes', node => {
  if (node.tagName === 'A') markLink(node)
  if (node.hasAttribute('data-mx-spoiler')) {
    node.setAttribute('tabindex', '0')
  }
  // The number a list starts at, nothing else
  if (!/^\d+$/.test(node.getAttribute('start') ?? '0')) {
    node.removeAttribute('start')
  }
})

const decodeAlias = (raw: string): string => {
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}

/**
 * A client that took `#2038](https://github.com` for a room alias: no
 * `:server`, no link. Its text goes back to the text around it, so that the
 * address it cut is linked whole.
 */
function unwrapFalseAliases(root: DocumentFragment): void {
  for (const a of root.querySelectorAll('a')) {
    const raw = /^https:\/\/matrix\.to\/#\/(#[^/?]*)/.exec(
      a.getAttribute('href') ?? ''
    )?.[1]
    // `#general%3Alinagora.com` is the alias too
    const alias = raw === undefined ? undefined : decodeAlias(raw)
    if (alias !== undefined && !/^#[^:\s]+:[^:\s]+(?::\d+)?$/.test(alias))
      a.replaceWith(a.textContent)
  }
}

/** A link as the sanitiser leaves those of the sender. */
function link(href: string, text: string): HTMLAnchorElement {
  const a = document.createElement('a')
  a.setAttribute('href', href)
  a.textContent = text
  markLink(a)
  return a
}

/** A part of a text as a node: a web or e-mail address becomes a link. */
function nodeOf(part: TextPart): string | HTMLAnchorElement {
  if (typeof part === 'string') return part
  // Phone numbers are linked in plain text only
  if ('phone' in part) return part.phone
  return 'email' in part
    ? link(`mailto:${part.email}`, part.email)
    : link(part.href, part.text)
}

/** A link that shows its own address is marked, to be drawn on one line. */
function markBareLinks(root: DocumentFragment): void {
  for (const a of root.querySelectorAll('a[href]')) {
    const bare = bareLink(a.getAttribute('href') ?? '', a.textContent)
    for (const [name, value] of Object.entries(bare ?? {}))
      a.setAttribute(name, value)
  }
}

/**
 * Each table in a box of its own, which scrolls sideways (`tableStyles`) and
 * takes the focus, so that the arrow keys scroll it. The box sits in a frame
 * (`data-table-wrap`), with an empty slot after it (`data-table-slot`) where
 * RichText puts the expand button: after the box in the Tab order, and fixed
 * at the corner of the frame while the box scrolls.
 */
function wrapTables(root: DocumentFragment): void {
  for (const table of root.querySelectorAll('table')) {
    const box = document.createElement('div')
    box.setAttribute('data-table-scroll', '')
    box.setAttribute('tabindex', '0')
    const wrap = document.createElement('div')
    wrap.setAttribute('data-table-wrap', '')
    const slot = document.createElement('span')
    slot.setAttribute('data-table-slot', '')
    table.replaceWith(wrap)
    box.append(table)
    wrap.append(box, slot)
  }
}

/**
 * Bare web and e-mail addresses in the text of the HTML become links, as in
 * plain text; each table gets its scroll box.
 */
function linkifyText(html: string): string {
  const template = document.createElement('template')
  template.innerHTML = html
  unwrapFalseAliases(template.content)
  template.content.normalize()
  const walker = document.createTreeWalker(
    template.content,
    NodeFilter.SHOW_TEXT
  )
  const texts: Text[] = []
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!(node.parentElement?.closest('a, code, pre') ?? null)) {
      texts.push(node as Text)
    }
  }
  for (const node of texts) {
    const parts = splitLinks(node.data)
    if (parts.length === 1 && typeof parts[0] === 'string') continue
    node.replaceWith(...parts.map(nodeOf))
  }
  // The links of the sender and those just made, on their sanitised text
  markBareLinks(template.content)
  wrapTables(template.content)
  return template.innerHTML
}

/** The formatted body without the quote of a reply (`<mx-reply>`), sanitised. */
export function sanitizeMessageHtml(html: string): string {
  return linkifyText(
    DOMPurify.sanitize(html.replace(/<mx-reply>[\s\S]*?<\/mx-reply>/g, ''), {
      ALLOWED_TAGS,
      ALLOWED_ATTR,
      // A test id names a click in the analytics: the sender never chooses
      // one (D651). DOMPurify drops it before `afterSanitizeAttributes`
      // runs, so the hook's own `message-link` stays; `data-mx-*` still pass.
      // Nor which link is cut to one line, nor what scrolls as a table.
      FORBID_ATTR: [
        'data-testid',
        'data-bare-link',
        'data-table-scroll',
        'data-table-wrap',
        'data-table-slot'
      ],
      ALLOWED_URI_REGEXP: /^(?:https?|mailto):/i,
      // Else `start="5"` is read as an address and dropped
      ADD_URI_SAFE_ATTR: ['start']
    })
  )
}
