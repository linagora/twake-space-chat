// Local design system: a tree of choices, one row per space indented by its
// depth (ARIA tree: `aria-level` = depth + 1, `aria-current` on the one the
// room is in now). Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Check, Icon } from '@linagora/twake-icons'
import { Box } from '@linagora/twake-mui'

import { NameAvatar } from '@/ds/NameAvatar/NameAvatar'
import { PickRowButton } from '@/ds/PickRowButton/PickRowButton'

import { useRovingFocus } from './useRovingFocus'

export interface SpaceTreeItem {
  id: string
  name: string
  /** 0 for a top-level space, one more per level of sub-space */
  depth: number
  isCurrent: boolean
  /** Logo of the space; its initials where null or missing */
  avatarUrl?: string | null
  /** A row that stands for no space (« No space »): no logo, name kept aligned */
  hasNoAvatar?: boolean
}

/**
 * The spaces as rows of a tree, `items` already in tree order. A click or
 * Enter on a row calls `onPick` with its id. Used by: MoveToSpaceDialog.
 */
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
    <Box role="tree" aria-label={label} ref={treeRef} onKeyDown={onKeyDown}>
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
          // px, not theme spacing: a plain length reads back the same everywhere.
          // 8 px: with the 8 px of the title bar, the logo of a top-level row
          // sits under the first letter of the dialog title.
          sx={{
            pl: `${String(8 + item.depth * 24)}px`,
            minHeight: 44,
            gap: '12px'
          }}
          onClick={() => {
            onPick(item.id)
          }}
        >
          {item.hasNoAvatar ? (
            <Box aria-hidden sx={{ width: 28, flexShrink: 0 }} />
          ) : (
            <NameAvatar
              name={item.name}
              size={28}
              src={item.avatarUrl ?? undefined}
            />
          )}
          {item.name}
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
