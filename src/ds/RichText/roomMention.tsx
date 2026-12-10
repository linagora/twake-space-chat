// Local design system: « @room », the pill of everyone in the room. Orange as
// a mention of the reader (D823), since it pings the reader too; a button
// that opens the info of the room when the caller gives a handler.
import { type ReactElement } from 'react'

import { type Theme } from '@linagora/twake-mui'

import { ownMentionLink, ownMentionPill } from '@/ds/mentionPill'

/**
 * « @room » as the push rules read it: never glued to a letter, a digit or
 * « _ » (so not in « foo@room.com » nor « @roommate »), any case. The same
 * pattern as `EVERYONE_IN_TEXT` of `domain/mention.ts`, which ds/ may not
 * import. One group: `split` puts each « @room » at an odd index.
 */
export const EVERYONE = /(?<![\p{L}\p{N}_])(@room)(?![\p{L}\p{N}_])/giu

/** The style of the « @room » pills inside a text. */
export const roomMentionStyles = (theme: Theme): object => ({
  '& [data-mention-room]': ownMentionPill(theme),
  // A button looks like the pill: the styles of the browser are reset, and
  // the pill of a link is stronger on hover, as the other mentions
  '& button[data-mention-room]': {
    font: 'inherit',
    // `normal`, as the inline pills have: a button is an inline-block, so an
    // inherited line height would make its block taller than their text
    lineHeight: 'normal',
    letterSpacing: 'inherit',
    border: 0,
    margin: 0,
    // The browser gives a button 1px above and below: the pill keeps its
    // 2px on the sides (mentionPill), as the others have no vertical padding
    py: 0,
    cursor: 'pointer',
    ...ownMentionLink(theme),
    '&:focus-visible': { outline: '2px solid currentColor', outlineOffset: 1 }
  }
})

/**
 * One « @room » of a plain text: a native button when `asButton` (keyboard
 * and pointer; the click is read by the box of RichText), else a span.
 */
export function RoomPill({
  text,
  asButton
}: {
  text: string
  asButton: boolean
}): ReactElement {
  return asButton ? (
    <button
      type="button"
      data-mention-room=""
      data-testid="message-room-mention"
    >
      {text}
    </button>
  ) : (
    <span data-mention-room="">{text}</span>
  )
}

function pillElement(text: string, asButton: boolean): HTMLElement {
  const pill = document.createElement(asButton ? 'button' : 'span')
  if (asButton) {
    pill.setAttribute('type', 'button')
    // Static id (D404, D651): the guard of controlIdsInSources reads JSX only
    pill.setAttribute('data-testid', 'message-room-mention')
  }
  pill.setAttribute('data-mention-room', '')
  pill.textContent = text
  return pill
}

/**
 * « @room » of a sanitised HTML, outside links and code, as pills: buttons
 * when `asButton`. Made here, after the sanitising, never from the HTML of
 * the sender.
 */
export function pillEveryone(html: string, asButton: boolean): string {
  if (!/@room/i.test(html)) return html
  const template = document.createElement('template')
  template.innerHTML = html
  const walker = document.createTreeWalker(
    template.content,
    NodeFilter.SHOW_TEXT
  )
  const nodes: Text[] = []
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.parentElement?.closest('a, code, pre')) nodes.push(n as Text)
  }
  for (const node of nodes) {
    const parts = node.data.split(EVERYONE)
    if (parts.length === 1) continue
    const fragment = document.createDocumentFragment()
    parts.forEach((part, i) => {
      if (i % 2 === 0) {
        fragment.append(part)
        return
      }
      fragment.append(pillElement(part, asButton))
    })
    node.replaceWith(fragment)
  }
  return template.innerHTML
}
