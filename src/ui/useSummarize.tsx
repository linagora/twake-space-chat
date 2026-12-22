import { useRef, useState, type ReactElement } from 'react'

import { Icon } from '@linagora/twake-icons'

import { type SummaryPeriod } from '@/domain/summaryPeriod'
import { AssistantIcon } from '@/ds/AssistantIcon/AssistantIcon'
import { MenuAction } from '@/ds/MenuAction/MenuAction'
import {
  Submenu,
  type MessageToolbarSubmenuRow
} from '@/ds/MessageToolbar/Submenu'
import { ChevronRight } from '@/ds/icons'

import { SummaryRangeDialog } from './SummaryRangeDialog'
import { useI18n } from './useI18n'

export interface SummarizeAction {
  onPick: (period: SummaryPeriod | 'unread') => void
}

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
        icon={<AssistantIcon />}
        label={t('summary.menu')}
        hasSubmenu
        trailing={<Icon icon={ChevronRight} size={16} />}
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
