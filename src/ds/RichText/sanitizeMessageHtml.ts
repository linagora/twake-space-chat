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
const ALLOWED_ATTR = ['href', 'start']
const MESSAGE_LINK = 'message-link'
const MESSAGE_EMAIL = 'message-email'

function markLink(a: Element): void {
  const isEmail = (a.getAttribute('href') ?? '').startsWith('mailto:')
  if (!isEmail) a.setAttribute('target', '_blank')
  a.setAttribute('rel', 'noreferrer noopener')
  a.setAttribute('data-testid', isEmail ? MESSAGE_EMAIL : MESSAGE_LINK)
}

DOMPurify.addHook('afterSanitizeAttributes', node => {
  if (node.tagName === 'A') markLink(node)
  if (node.hasAttribute('data-mx-spoiler')) {
    node.setAttribute('tabindex', '0')
  }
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

function unwrapFalseAliases(root: DocumentFragment): void {
  for (const a of root.querySelectorAll('a')) {
    const raw = /^https:\/\/matrix\.to\/#\/(#[^/?]*)/.exec(
      a.getAttribute('href') ?? ''
    )?.[1]
    const alias = raw === undefined ? undefined : decodeAlias(raw)
    if (alias !== undefined && !/^#[^:\s]+:[^:\s]+(?::\d+)?$/.test(alias))
      a.replaceWith(a.textContent)
  }
}

function link(href: string, text: string): HTMLAnchorElement {
  const a = document.createElement('a')
  a.setAttribute('href', href)
  a.textContent = text
  markLink(a)
  return a
}

function nodeOf(part: TextPart): string | HTMLAnchorElement {
  if (typeof part === 'string') return part
  if ('phone' in part) return part.phone
  return 'email' in part
    ? link(`mailto:${part.email}`, part.email)
    : link(part.href, part.text)
}

function markBareLinks(root: DocumentFragment): void {
  for (const a of root.querySelectorAll('a[href]')) {
    const bare = bareLink(a.getAttribute('href') ?? '', a.textContent)
    for (const [name, value] of Object.entries(bare ?? {}))
      a.setAttribute(name, value)
  }
}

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
  markBareLinks(template.content)
  wrapTables(template.content)
  return template.innerHTML
}

export function sanitizeMessageHtml(html: string): string {
  return linkifyText(
    DOMPurify.sanitize(html.replace(/<mx-reply>[\s\S]*?<\/mx-reply>/g, ''), {
      ALLOWED_TAGS,
      ALLOWED_ATTR,
      FORBID_ATTR: [
        'data-testid',
        'data-bare-link',
        'data-table-scroll',
        'data-table-wrap',
        'data-table-slot'
      ],
      ALLOWED_URI_REGEXP: /^(?:https?|mailto):/i,
      ADD_URI_SAFE_ATTR: ['start']
    })
  )
}
