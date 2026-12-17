import { type Theme } from '@linagora/twake-mui'

import { mentionLink, ownMentionLink } from '@/ds/mentionPill'

import { linkPills } from './linkPill'
import { roomMentionStyles } from './roomMention'
import { tableStyles } from './tableStyles'

export const formattedStyles = (theme: Theme, highlight?: string): object => ({
  ...(highlight && {
    '& mark[data-testid="highlight"]': {
      color: 'inherit',
      fontWeight: 700,
      borderRadius: 0.5,
      backgroundColor: theme.alpha(theme.vars.palette.warning.main, 0.15)
    }
  }),
  ...linkPills(theme),
  ...tableStyles,
  '& a[data-mention]': mentionLink(theme),
  '& a[data-mention][data-mention-self]': ownMentionLink(theme),
  ...roomMentionStyles(theme),
  '& [data-mx-spoiler]:not([data-revealed]):not(:focus)': {
    color: 'transparent',
    backgroundColor: 'text.primary',
    borderRadius: 0.5,
    cursor: 'pointer',
    userSelect: 'none',
    '& *': { color: 'transparent', visibility: 'hidden' }
  }
})
