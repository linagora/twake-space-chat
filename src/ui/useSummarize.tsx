import { useRef, useState, type ReactElement } from 'react'

import { Ai, Icon } from '@linagora/twake-icons'

import { type SummaryPeriod } from '@/domain/summaryPeriod'
import { ExpandMore } from '@/ds/icons'
import { MenuAction } from '@/ds/MenuAction/MenuAction'
import {
  Submenu,
  type MessageToolbarSubmenuRow
} from '@/ds/MessageToolbar/Submenu'

import { SummaryRangeDialog } from './SummaryRangeDialog'
import { useI18n } from './useI18n'

/** What the screen does with a period picked in the header menu. */
export interface SummarizeAction {
  onPick: (period: SummaryPeriod | 'unread') => void
}

/**
 * « Summarize › » of the header « … » (extends D933): the line, the submenu
 * of its five periods (the one of the message menu, drawn inside the menu so
 * that it takes no pointer) and the dialog of « Custom range… ».
 *
 * How it works: the line opens the submenu on a press, anchored to itself;
 * the anchor is dropped while the menu is closed so that it opens again
 * without a submenu. A period closes the menu and goes to `summarize.onPick`.
 *
 * Used by: RoomHeaderMenu. `line` and `submenu` go in the menu, `dialog` beside it.
 */
export function useSummarize(
  summarize: SummarizeAction | null | undefined,
  isMenuOpen: boolean,
  closeMenu: () => void
): {
  line: ReactElement | null
  submenu: ReactElement | null
  dialog: ReactElement | null
} {
  const { t } = useI18n()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [isRangeOpen, setIsRangeOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  // State adjusted during render when a prop changes (react.dev)
  if (!isMenuOpen && anchor) setAnchor(null)
  if (!summarize) return { line: null, submenu: null, dialog: null }

  const row = (
    key: string,
    label: string,
    pick: () => void
  ): MessageToolbarSubmenuRow => ({
    key,
    label,
    'data-testid': `summary-${key}`,
    onClick: pick
  })
  const period = (
    key: string,
    label: string,
    p: SummaryPeriod | 'unread'
  ): MessageToolbarSubmenuRow =>
    row(key, label, () => {
      summarize.onPick(p)
    })
  const rows = [
    period('since-read', t('summary.sinceRead'), 'unread'),
    period('today', t('summary.today'), { kind: 'today' }),
    period('last7', t('summary.last7'), { kind: 'days', days: 7 }),
    period('last30', t('summary.last30'), { kind: 'days', days: 30 }),
    row('custom', t('summary.custom'), () => {
      setIsRangeOpen(true)
    })
  ]
  return {
    line: (
      <MenuAction
        key="menu-summarize"
        data-testid="menu-summarize"
        icon={<Icon icon={Ai} />}
        label={t('summary.menu')}
        hasSubmenu
        trailing={
          <ExpandMore
            width={16}
            height={16}
            fill="currentColor"
            aria-hidden
            style={{ transform: 'rotate(-90deg)', marginLeft: 4 }}
          />
        }
        onClick={event => {
          setAnchor(event.currentTarget)
        }}
      />
    ),
    submenu: anchor ? (
      <Submenu
        key="summary-submenu"
        ref={ref}
        anchor={anchor}
        submenu={{ label: t('summary.menu'), rows }}
        isFocused
        // Opened by a press: it stays until a pick, Escape or arrow left
        onEnter={() => undefined}
        onLeave={() => undefined}
        onBack={() => {
          setAnchor(null)
        }}
        onPick={(picked, event) => {
          setAnchor(null)
          closeMenu()
          picked.onClick(event)
        }}
      />
    ) : null,
    dialog: (
      <SummaryRangeDialog
        open={isRangeOpen}
        onClose={() => {
          setIsRangeOpen(false)
        }}
        onConfirm={range => {
          summarize.onPick({ kind: 'range', ...range })
        }}
      />
    )
  }
}
