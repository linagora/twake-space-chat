import { type ReactElement, type ReactNode } from 'react'

import { Box, ListItem } from '@linagora/twake-mui'

import { ListRowButton } from '@/ds/ListRow/ListRow'

export function PostRow({
  lead,
  isOpen,
  onOpen,
  children,
  'data-testid': testId
}: {
  lead: ReactNode
  isOpen: boolean
  onOpen: () => void
  children: ReactNode
  'data-testid'?: string
}): ReactElement {
  return (
    <ListItem disablePadding sx={{ alignItems: 'center' }}>
      <Box sx={{ pl: 2.5, pr: 0.5 }}>{lead}</Box>
      <ListRowButton
        data-testid={testId}
        selected={isOpen}
        aria-current={isOpen ? 'true' : undefined}
        onClick={onOpen}
        sx={{ flex: 1, minWidth: 0, alignItems: 'flex-start', py: 1.25 }}
      >
        {children}
      </ListRowButton>
    </ListItem>
  )
}
