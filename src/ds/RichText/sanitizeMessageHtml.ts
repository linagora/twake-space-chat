// The HTML of a message comes from other users: sanitised with a short list
// of allowed tags before it is rendered.
import DOMPurify from 'dompurify'

const ALLOWED_TAGS = [
  'a',
  'b',
  'blockquote',
  'br',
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
  'u',
  'ul'
]
const ALLOWED_ATTR = ['href']

// Links open outside the app, without handing it to the target. A spoiler
// (`data-mx-spoiler`) is hidden until clicked or reached by the keyboard
DOMPurify.addHook('afterSanitizeAttributes', node => {
  if (node.tagName === 'A') {
    node.setAttribute('target', '_blank')
    node.setAttribute('rel', 'noreferrer noopener')
  }
  if (node.hasAttribute('data-mx-spoiler')) {
    node.setAttribute('tabindex', '0')
  }
})

/** The formatted body without the quote of a reply (`<mx-reply>`), sanitised. */
export function sanitizeMessageHtml(html: string): string {
  return DOMPurify.sanitize(
    html.replace(/<mx-reply>[\s\S]*?<\/mx-reply>/g, ''),
    {
      ALLOWED_TAGS,
      ALLOWED_ATTR,
      ALLOWED_URI_REGEXP: /^(?:https?|mailto):/i
    }
  )
}
