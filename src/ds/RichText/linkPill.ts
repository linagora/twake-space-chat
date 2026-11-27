// Local design system: the links of a message as pills (Clément, 2026-11-25,
// choice 1-B of the mockup « Liens et pseudos »): a web link, an e-mail
// address and a phone number take the shape and the blue of the mention
// pill, with an icon before the text, never underlined, the block stronger
// on hover. A mention keeps its own pill, without an icon.
import { type Theme } from '@linagora/twake-mui'

import { mentionLink } from '@/ds/mentionPill'

/** A 16 px wide icon of @linagora/twake-icons, as a CSS image. */
const svg = (viewBox: string, path: string): string =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}"><path d="${path}"/></svg>`
  )}")`

// ponytail: the paths of `Link`, `Email` and `Telephone` of
// @linagora/twake-icons 3.0.0, copied: the links of a formatted message are
// HTML, not React, so the icon is a `::before` and needs an image. Copy them
// again if the package redraws them.
const LINK = svg(
  '0 0 16 8',
  'M12 0H8.8v1.6H12c1.32 0 2.4 1.08 2.4 2.4S13.32 6.4 12 6.4H8.8V8H12c2.208 0 4-1.792 4-4s-1.792-4-4-4M7.2 6.4H4C2.68 6.4 1.6 5.32 1.6 4S2.68 1.6 4 1.6h3.2V0H4C1.792 0 0 1.792 0 4s1.792 4 4 4h3.2zM4.8 3.2h6.4v1.6H4.8z'
)
const EMAIL = svg(
  '0 0 16 13',
  'M16 1.6c0-.88-.72-1.6-1.6-1.6H1.6C.72 0 0 .72 0 1.6v9.6c0 .88.72 1.6 1.6 1.6h12.8c.88 0 1.6-.72 1.6-1.6zm-1.6 0L8 5.6l-6.4-4zm0 9.6H1.6v-8l6.4 4 6.4-4z'
)
const PHONE = svg(
  '0 0 16 16',
  'M15.067 16q-2.778 0-5.49-1.211-2.71-1.211-4.933-3.433-2.22-2.222-3.433-4.934Q.001 3.712 0 .933q0-.4.267-.666A.9.9 0 0 1 .933 0h3.6q.312 0 .556.211t.289.5l.578 3.111q.045.356-.023.6a.94.94 0 0 1-.244.422L3.533 7.022a11 11 0 0 0 1.056 1.59q.61.765 1.344 1.477.69.69 1.445 1.278t1.6 1.077l2.089-2.088q.2-.201.522-.3a1.4 1.4 0 0 1 .633-.056l3.067.622q.311.09.511.322.2.234.2.523v3.6a.9.9 0 0 1-.267.666.9.9 0 0 1-.666.267'
)

const PILL = 'a[href]:not([data-mention])'
const MAIL = '[href^="mailto:" i]'
const TEL = '[href^="tel:" i]'

/**
 * The attributes of a web link whose text is its own address (`https://`
 * may be left out of the text): it stays on one line, cut by the CSS of
 * `linkPills`, and the pointer shows the whole address. Nothing for any other
 * link.
 *
 * Used by: RichText (plain text), sanitizeMessageHtml (formatted).
 */
export const bareLink = (
  href: string,
  text: string
): { 'data-bare-link': ''; title: string } | null =>
  /^https?:\/\//i.test(href) && (text === href || `https://${text}` === href)
    ? { 'data-bare-link': '', title: href }
    : null

/** The icon, painted in the colour of the text: hidden from screen readers
 * (an empty `content`), the name of the link stays its text. */
const icon = (image: string): object => ({
  '&::before': { maskImage: image }
})

/**
 * The rules of the link pills, for the root of a text: every link but a
 * mention. The colours are those of the mention pill, measured AA on the
 * received and own bubbles, light and dark (see `mentionPill.ts`).
 *
 * Used by: RichText, plain and formatted.
 */
export const linkPills = (theme: Theme): object => ({
  [`& ${PILL}`]: {
    ...mentionLink(theme),
    fontWeight: 500,
    px: '4px',
    '&::before': {
      content: '""',
      display: 'inline-block',
      width: '0.85em',
      height: '0.85em',
      mr: '4px',
      verticalAlign: '-0.1em',
      backgroundColor: 'currentColor',
      maskRepeat: 'no-repeat',
      maskPosition: 'center',
      maskSize: 'contain'
    }
  },
  // A bare address: one line, its end cut. `inline-block` for `max-width` to
  // apply, at the bottom of the row, since hiding the overflow moves its
  // baseline
  '& a[data-bare-link]': {
    display: 'inline-block',
    maxWidth: '100%',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    verticalAlign: 'bottom'
  },
  // Each kind its own icon, the three selectors apart
  [`& ${PILL}:not(${MAIL}):not(${TEL})`]: icon(LINK),
  [`& ${PILL}${MAIL}`]: icon(EMAIL),
  [`& ${PILL}${TEL}`]: icon(PHONE)
})
