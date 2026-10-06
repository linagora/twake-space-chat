// Local design system: the bar of a search in a conversation, under its
// header: what was searched, « 2 of 5 », ↑ to an older match, ↓ to a newer
// one, × to close, as in Slack. Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Cross, Down, Icon, Magnifier, Up } from '@linagora/twake-icons'
import { Box, IconButton } from '@linagora/twake-mui'

export interface SearchMatchBarProps {
  /** What was searched. */
  query: string
  /** « 2 of 5 ». */
  position: string
  olderLabel: string
  newerLabel: string
  closeLabel: string
  /** Null at the oldest match: the button is disabled. */
  onOlder: (() => void) | null
  /** Null at the newest match. */
  onNewer: (() => void) | null
  onClose: () => void
}

export function SearchMatchBar({
  query,
  position,
  olderLabel,
  newerLabel,
  closeLabel,
  onOlder,
  onNewer,
  onClose
}: SearchMatchBarProps): ReactElement {
  return (
    <Box
      role="search"
      data-testid="search-match-bar"
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        pl: 3,
        pr: 1,
        py: 0.25,
        borderBottom: 1,
        borderColor: 'divider',
        backgroundColor: 'background.paper',
        typography: 'body2'
      }}
    >
      <Icon icon={Magnifier} size={16} aria-hidden />
      <Box
        sx={{
          flex: 1,
          minWidth: 0,
          fontWeight: 500,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap'
        }}
      >
        {query}
      </Box>
      <Box
        aria-live="polite"
        data-testid="search-match-position"
        sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}
      >
        {position}
      </Box>
      <IconButton
        size="small"
        aria-label={olderLabel}
        title={olderLabel}
        data-testid="search-match-older"
        disabled={onOlder === null}
        onClick={onOlder ?? undefined}
      >
        <Icon icon={Up} size={16} />
      </IconButton>
      <IconButton
        size="small"
        aria-label={newerLabel}
        title={newerLabel}
        data-testid="search-match-newer"
        disabled={onNewer === null}
        onClick={onNewer ?? undefined}
      >
        <Icon icon={Down} size={16} />
      </IconButton>
      <IconButton
        size="small"
        aria-label={closeLabel}
        title={closeLabel}
        data-testid="search-match-close"
        onClick={onClose}
      >
        <Icon icon={Cross} size={16} />
      </IconButton>
    </Box>
  )
}
