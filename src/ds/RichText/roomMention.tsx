import { type ReactElement } from 'react'

import { type Theme } from '@linagora/twake-mui'

import { ownMentionLink, ownMentionPill } from '@/ds/mentionPill'

export const EVERYONE = /(?<![\p{L}\p{N}_])(@room)(?![\p{L}\p{N}_])/giu

export const roomMentionStyles = (theme: Theme): object => ({
  '& [data-mention-room]': ownMentionPill(theme),
  '& button[data-mention-room]': {
    font: 'inherit',
    lineHeight: 'normal',
    letterSpacing: 'inherit',
    border: 0,
    margin: 0,
    py: 0,
    cursor: 'pointer',
    ...ownMentionLink(theme),
    '&:focus-visible': { outline: '2px solid currentColor', outlineOffset: 1 }
  }
})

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
    pill.setAttribute('data-testid', 'message-room-mention')
  }
  pill.setAttribute('data-mention-room', '')
  pill.textContent = text
  return pill
}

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
