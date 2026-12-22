import { useState, type ReactElement, type ReactNode } from 'react'

import { CrossSmall, Icon, Left, Right } from '@linagora/twake-icons'
import { Box } from '@linagora/twake-mui'

import { useDense } from '../Density/Density'
import { IconAction } from '../IconAction/IconAction'

export interface BannerItem {
  key: string
  priority: number
  content: ReactNode
  actions?: ReactNode
  onClose?: () => void
  'data-testid'?: string
}

export function BannerStack({
  items,
  previousLabel,
  nextLabel,
  closeLabel
}: {
  items: readonly BannerItem[]
  previousLabel: string
  nextLabel: string
  closeLabel: string
}): ReactElement | null {
  const isDense = useDense()
  const [wanted, setIndex] = useState(0)
  const sorted = [...items].sort((a, b) => a.priority - b.priority)
  const index = Math.min(wanted, sorted.length - 1)
  const item = sorted.at(index)
  if (!item) return null
  return (
    <Box
      data-testid={item['data-testid']}
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        minHeight: isDense ? 40 : 48,
        pl: 3,
        pr: 1,
        typography: 'body2',
        bgcolor: 'action.hover'
      }}
    >
      <Box sx={{ flex: 1, minWidth: 0 }}>{item.content}</Box>
      {item.actions}
      {sorted.length > 1 ? (
        <>
          <Box
            data-testid="banner-stack-position"
            sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}
          >
            {`${String(index + 1)}/${String(sorted.length)}`}
          </Box>
          <IconAction
            size="small"
            label={previousLabel}
            data-testid="banner-stack-previous"
            disabled={index === 0}
            onClick={() => {
              setIndex(index - 1)
            }}
          >
            <Icon icon={Left} size={16} />
          </IconAction>
          <IconAction
            size="small"
            label={nextLabel}
            data-testid="banner-stack-next"
            disabled={index === sorted.length - 1}
            onClick={() => {
              setIndex(index + 1)
            }}
          >
            <Icon icon={Right} size={16} />
          </IconAction>
        </>
      ) : null}
      {item.onClose ? (
        <IconAction
          size="small"
          label={closeLabel}
          data-testid="banner-stack-close"
          onClick={item.onClose}
        >
          <Icon icon={CrossSmall} />
        </IconAction>
      ) : null}
    </Box>
  )
}
