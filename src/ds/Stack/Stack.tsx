// Local design system: a flex box with spacing in theme units, so screens
// lay out without `sx` (twake-react-app section 5). Candidate for twake-ui.
import { type ElementType, type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

export interface StackProps {
  direction?: 'row' | 'column'
  /** Theme spacing units. */
  gap?: number
  padding?: number
  paddingX?: number
  paddingY?: number
  align?: 'start' | 'center' | 'end' | 'stretch' | 'baseline'
  justify?: 'start' | 'center' | 'end' | 'space-between'
  /** Takes the free space of its parent. */
  grow?: boolean
  /** Scrolls when its content is taller. */
  scroll?: boolean
  wrap?: boolean
  textAlign?: 'left' | 'center' | 'right'
  component?: ElementType
  children?: ReactNode
  'data-testid'?: string
}

const FLEX: Record<string, string> = {
  start: 'flex-start',
  end: 'flex-end',
  center: 'center',
  stretch: 'stretch',
  baseline: 'baseline',
  'space-between': 'space-between'
}

export function Stack({
  direction = 'column',
  gap = 0,
  padding,
  paddingX,
  paddingY,
  align,
  justify,
  grow = false,
  scroll = false,
  wrap = false,
  textAlign,
  component = 'div',
  children,
  'data-testid': testId
}: StackProps): ReactElement {
  return (
    <Box
      component={component}
      data-testid={testId}
      sx={{
        display: 'flex',
        flexDirection: direction,
        gap,
        p: padding,
        px: paddingX,
        py: paddingY,
        alignItems: align ? FLEX[align] : undefined,
        justifyContent: justify ? FLEX[justify] : undefined,
        flexWrap: wrap ? 'wrap' : undefined,
        textAlign,
        ...(grow && { flex: 1, minWidth: 0, minHeight: 0 }),
        ...(scroll && { overflowY: 'auto' })
      }}
    >
      {children}
    </Box>
  )
}
