import {
  type ComponentProps,
  type ElementType,
  type ReactElement,
  type AriaRole,
  type ReactNode,
  type UIEvent
} from 'react'

import { Box } from '@linagora/twake-mui'

import { FloatingWindowsGap } from '../FloatingWindow/FloatingWindowsGap'
import { noBarOnPhone } from '../noBarOnPhone'
import { barShownOnScroll, showBarOnScroll } from '../scrollbarOnScroll'

export interface StackProps {
  direction?: 'row' | 'column'
  gap?: number
  padding?: number
  paddingX?: number
  paddingY?: number
  paddingBottom?: number
  maxWidth?: number
  align?: 'start' | 'center' | 'end' | 'stretch' | 'baseline'
  justify?: 'start' | 'center' | 'end' | 'space-between'
  grow?: boolean
  basis?: string
  width?: string
  scroll?: boolean
  scrollbarGutter?: string
  barOnScroll?: boolean
  isBarHiddenOnPhone?: boolean
  wrap?: boolean
  sticky?: boolean
  textAlign?: 'left' | 'center' | 'right'
  component?: ElementType
  role?: AriaRole
  onNearEnd?: () => void
  onScroll?: (scrollTop: number) => void
  onSubmit?: ComponentProps<'form'>['onSubmit']
  noValidate?: boolean
  children?: ReactNode
  'data-testid'?: string
}

const NEAR_END = 0.8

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
  paddingBottom,
  maxWidth,
  align,
  justify,
  grow = false,
  basis,
  width,
  scroll = false,
  scrollbarGutter,
  barOnScroll = false,
  isBarHiddenOnPhone = false,
  wrap = false,
  sticky = false,
  textAlign,
  component = 'div',
  role,
  onNearEnd,
  onScroll,
  onSubmit,
  noValidate,
  children,
  'data-testid': testId
}: StackProps): ReactElement {
  return (
    <Box
      component={component}
      data-testid={testId}
      role={role}
      ref={scroll && barOnScroll ? showBarOnScroll : undefined}
      onSubmit={onSubmit}
      noValidate={noValidate}
      onScroll={
        onNearEnd || onScroll
          ? (event: UIEvent<HTMLDivElement>) => {
              const element = event.currentTarget
              onScroll?.(element.scrollTop)
              if (
                onNearEnd &&
                element.scrollTop + element.clientHeight >=
                  element.scrollHeight * NEAR_END
              ) {
                onNearEnd()
              }
            }
          : undefined
      }
      sx={[
        {
          display: 'flex',
          flexDirection: direction,
          gap,
          ...((component === 'ul' || component === 'ol') && {
            listStyle: 'none',
            m: 0
          }),
          p:
            padding ??
            (component === 'ul' || component === 'ol' ? 0 : undefined),
          px: paddingX,
          py: paddingY,
          pb: paddingBottom,
          ...(maxWidth && { width: '100%', maxWidth }),
          alignItems: align ? FLEX[align] : undefined,
          justifyContent: justify ? FLEX[justify] : undefined,
          flexWrap: wrap ? 'wrap' : undefined,
          textAlign,
          ...(grow && { flex: 1, minWidth: 0, minHeight: 0 }),
          ...(basis && { flex: `1 1 ${basis}` }),
          ...(width && { flex: `0 0 ${width}`, width }),
          ...(scroll && barOnScroll && barShownOnScroll),
          ...(scroll && {
            overflowY: 'auto',
            ...(scrollbarGutter && { scrollbarGutter })
          }),
          ...(sticky && {
            position: 'sticky',
            top: 0,
            zIndex: 1,
            bgcolor: 'background.paper',
            '&::before': {
              content: '""',
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: '100%',
              height: 24,
              bgcolor: 'background.paper'
            }
          })
        },
        scroll && isBarHiddenOnPhone && noBarOnPhone
      ]}
    >
      {children}
      {scroll ? <FloatingWindowsGap /> : null}
    </Box>
  )
}
