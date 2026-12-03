// Local design system: the rules of the formatted text of a message, shared
// by the message and by the windows that show a part of it (a table), so
// that links, pills and spoilers look the same in both.
import { type Theme } from '@linagora/twake-mui'

import { mentionLink, ownMentionLink } from '@/ds/mentionPill'

import { linkPills } from './linkPill'
import { roomMentionStyles } from './roomMention'
import { tableStyles } from './tableStyles'

/**
 * The rules for the root of a formatted text: the words of a search in bold,
 * links as pills, tables, people and rooms as pills, spoilers hidden.
 *
 * Used by: RichText, TableExpandDialog.
 */
export const formattedStyles = (theme: Theme, highlight?: string): object => ({
  ...(highlight && {
    '& mark[data-testid="highlight"]': {
      color: 'inherit',
      fontWeight: 700,
      borderRadius: 0.5,
      backgroundColor: theme.alpha(theme.vars.palette.warning.main, 0.15)
    }
  }),
  // A web link, an address, a number: a pill with its icon
  ...linkPills(theme),
  ...tableStyles,
  // A person or a room to open, its block stronger on hover; it wins
  // over the colour of the links of the bubble
  '& a[data-mention]': mentionLink(theme),
  // After it, and more specific: wins over the blue, hover included
  '& a[data-mention][data-mention-self]': ownMentionLink(theme),
  // « @room »: orange, a button when it opens the info of the room
  ...roomMentionStyles(theme),
  // A spoiler is a block of the colour of the text until revealed
  '& [data-mx-spoiler]:not([data-revealed]):not(:focus)': {
    color: 'transparent',
    backgroundColor: 'text.primary',
    borderRadius: 0.5,
    cursor: 'pointer',
    userSelect: 'none',
    '& *': { color: 'transparent', visibility: 'hidden' }
  }
})
