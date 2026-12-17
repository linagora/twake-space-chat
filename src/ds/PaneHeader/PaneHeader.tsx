import {
  useEffect,
  useId,
  useRef,
  type ReactElement,
  type ReactNode
} from 'react'

import { Box, Typography, useTheme } from '@linagora/twake-mui'

import { useDense } from '@/ds/Density/Density'
import { CAN_HOVER } from '@/ds/hover'

import { visuallyHidden } from '../visuallyHidden'

export const PANE_HEADER_HEIGHT = { comfortable: 56, compact: 48 } as const

export interface PaneHeaderProps {
  title: string
  subtitle?: ReactNode
  titleMark?: ReactNode
  titleBadge?: ReactNode
  avatar?: ReactNode
  actions?: ReactNode
  level?: 1 | 2
  navigation?: ReactNode
  focusKey?: string
  isTitleHidden?: boolean
  isFloating?: boolean
  isTransparent?: boolean
  onTitleClick?: () => void
  isBarClickable?: boolean
  titleActionLabel?: string
  titlePlaceholder?: ReactNode
  bar?: ReactNode
}

export function PaneHeader({
  title,
  subtitle,
  titleMark,
  titleBadge,
  avatar,
  actions,
  level = 2,
  navigation,
  focusKey,
  isTitleHidden = false,
  isFloating = false,
  isTransparent = false,
  onTitleClick,
  isBarClickable = false,
  titleActionLabel,
  titlePlaceholder,
  bar
}: PaneHeaderProps): ReactElement {
  const heading = useRef<HTMLHeadingElement>(null)
  const actionId = useId()
  const isDense = useDense()
  const theme = useTheme()
  useEffect(() => {
    if (focusKey !== undefined) heading.current?.focus({ preventScroll: true })
  }, [focusKey])

  const isBarPress = isBarClickable && onTitleClick !== undefined
  const header = (
    <Box
      data-testid="pane-header"
      onClick={
        isBarPress
          ? event => {
              const target = event.target as Element
              if (
                event.currentTarget.contains(target) &&
                !target.closest('button, a, [role=menu]')
              )
                onTitleClick()
            }
          : undefined
      }
      sx={{
        ...(isBarPress ? { cursor: 'pointer' } : {}),
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        px: 2,
        flexShrink: 0,
        ...(isTitleHidden
          ? { justifyContent: 'flex-end', pt: 1 }
          : {
              height: PANE_HEADER_HEIGHT[isDense ? 'compact' : 'comfortable'],
              ...(isTransparent
                ? {
                    pointerEvents: 'none',
                    '& button, & a, & [role=button]': { pointerEvents: 'auto' }
                  }
                : {
                    backgroundColor: 'background.paper',
                    borderBottom: 1,
                    borderColor: 'divider'
                  })
            })
      }}
    >
      {bar ?? (
        <>
          {navigation}
          <Box
            sx={{
              flex: 1,
              minWidth: isTransparent ? 152 : 0,
              display: 'flex',
              alignItems: 'center'
            }}
          >
            <Box
              sx={{
                minWidth: 0,
                display: 'flex',
                alignItems: 'center',
                gap: 1,
                ...(isTransparent
                  ? {
                      textShadow: '0 1px 2px rgba(255,255,255,.6)',
                      ...theme.applyStyles('dark', {
                        textShadow: '0 1px 2px rgba(0,0,0,.4)'
                      })
                    }
                  : {}),
                ...(onTitleClick
                  ? {
                      position: 'relative',
                      mx: -1,
                      px: 1,
                      borderRadius: '12px',
                      cursor: 'pointer',
                      [CAN_HOVER]: {
                        '&:hover': { backgroundColor: 'action.hover' }
                      },
                      '&:has(button:focus-visible)': {
                        outline: 2,
                        outlineOffset: -2
                      }
                    }
                  : { flex: 1 })
              }}
            >
              {avatar}
              <Box
                sx={isTitleHidden ? visuallyHidden : { flex: 1, minWidth: 0 }}
              >
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                  {titleMark}
                  <Typography
                    variant="h5"
                    component={level === 1 ? 'h1' : 'h2'}
                    noWrap
                    dir="auto"
                    ref={heading}
                    tabIndex={focusKey === undefined ? undefined : -1}
                    sx={{ '&:focus': { outline: 'none' }, minWidth: 0 }}
                  >
                    {titlePlaceholder ? (
                      <>
                        <Box component="span" sx={visuallyHidden}>
                          {title}
                        </Box>
                        {titlePlaceholder}
                      </>
                    ) : onTitleClick ? (
                      <Box
                        component="button"
                        type="button"
                        data-testid="pane-title-button"
                        aria-describedby={
                          titleActionLabel ? actionId : undefined
                        }
                        onClick={onTitleClick}
                        sx={{
                          all: 'unset',
                          cursor: 'pointer',
                          display: 'inline-block',
                          minHeight: 24,
                          lineHeight: '24px',
                          maxWidth: '100%',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          verticalAlign: 'middle',
                          '&::after': {
                            content: '""',
                            position: 'absolute',
                            inset: 0
                          }
                        }}
                      >
                        {title}
                      </Box>
                    ) : (
                      title
                    )}
                  </Typography>
                  {titleBadge}
                </Box>
                {subtitle ? (
                  <Typography
                    variant="caption"
                    component="p"
                    noWrap
                    sx={{
                      color: theme.vars.palette.text.secondary,
                      minHeight: '1lh',
                      '& button': {
                        maxWidth: '100%',
                        verticalAlign: 'bottom',
                        '&:focus-visible': {
                          outline: `2px solid ${theme.vars.palette.primary.main}`,
                          outlineOffset: '-2px',
                          borderRadius: '4px',
                          textDecoration: 'underline'
                        }
                      }
                    }}
                    data-testid="pane-subtitle"
                  >
                    {subtitle}
                  </Typography>
                ) : null}
                {onTitleClick && titleActionLabel ? (
                  <Box component="span" id={actionId} sx={visuallyHidden}>
                    {titleActionLabel}
                  </Box>
                ) : null}
              </Box>
            </Box>
          </Box>
          {actions}
        </>
      )}
    </Box>
  )
  return isFloating ? (
    <Box sx={{ height: 0, position: 'relative', zIndex: 1 }}>
      <Box sx={{ position: 'absolute', top: 0, right: 0 }}>{header}</Box>
    </Box>
  ) : (
    header
  )
}
