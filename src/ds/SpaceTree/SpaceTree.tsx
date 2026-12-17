import { type ReactElement, type ReactNode } from 'react'

import { Check, Icon } from '@linagora/twake-icons'
import { Box } from '@linagora/twake-mui'

import { PickRowButton } from '@/ds/PickRowButton/PickRowButton'

import { SpaceLabel } from './SpaceLabel'
import { useRovingFocus } from './useRovingFocus'

export interface SpaceTreeItem {
  id: string
  name: string
  depth: number
  isCurrent: boolean
  avatarUrl?: string | null
  avatar?: ReactNode
  hasNoAvatar?: boolean
}

export function SpaceTree({
  items,
  label,
  disabled = false,
  onPick
}: {
  items: SpaceTreeItem[]
  label: string
  disabled?: boolean
  onPick: (id: string) => void
}): ReactElement {
  const current = items.findIndex(item => item.isCurrent)
  const { treeRef, activeIndex, onKeyDown, onRowFocus } = useRovingFocus(
    Math.max(current, 0)
  )
  return (
    <Box
      role="tree"
      aria-label={label}
      ref={treeRef}
      onKeyDown={onKeyDown}
      sx={{ paddingBottom: '24px' }}
    >
      {items.map((item, index) => (
        <PickRowButton
          key={item.id}
          role="treeitem"
          aria-level={item.depth + 1}
          aria-current={item.isCurrent ? 'true' : undefined}
          selected={item.isCurrent}
          disabled={disabled}
          tabIndex={index === activeIndex ? 0 : -1}
          onFocus={() => {
            onRowFocus(index)
          }}
          data-testid={`space-tree-${item.id}`}
          sx={{
            pl: `${String(8 + item.depth * 24)}px`,
            minHeight: 44
          }}
          onClick={() => {
            onPick(item.id)
          }}
        >
          <SpaceLabel
            name={item.name}
            avatarUrl={item.avatarUrl}
            avatar={item.avatar}
            hasNoAvatar={item.hasNoAvatar}
          />
          {item.isCurrent ? (
            <Box
              component="span"
              aria-hidden
              data-testid="space-current-mark"
              sx={{
                ml: 'auto',
                display: 'inline-flex',
                color: 'primary.main'
              }}
            >
              <Icon icon={Check} size={18} />
            </Box>
          ) : null}
        </PickRowButton>
      ))}
    </Box>
  )
}
