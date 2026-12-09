// Local design system: the header of a pane: avatar, title, subtitle,
// actions. Candidate for twake-ui.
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

/**
 * The height of every pane header, border included: the room, its info, a
 * profile, a thread side by side end on the same line, whatever they hold
 * (a subtitle, a button, a larger text), and the top of the left column
 * beside them (`SidebarHeader`). Compact is that of an icon button.
 */
export const PANE_HEADER_HEIGHT = { comfortable: 56, compact: 48 } as const

export interface PaneHeaderProps {
  title: string
  subtitle?: ReactNode
  /** A mark before the title (a resolved thread). */
  titleMark?: ReactNode
  /** A mark after the title (an assistant brought in). */
  titleBadge?: ReactNode
  /** A picture before the title. */
  avatar?: ReactNode
  actions?: ReactNode
  /** h1 for the main area, h2 elsewhere. */
  level?: 1 | 2
  /** Before everything: the way back on a phone. */
  navigation?: ReactNode
  /**
   * A new value moves the focus to the title: a new view announces itself
   * to screen readers, and the keyboard starts from it (RGAA 12.x).
   */
  focusKey?: string
  /**
   * The title is read by screen readers only, and the header draws its
   * actions alone: inside a page that already names the view (Twake Space).
   */
  isTitleHidden?: boolean
  /**
   * The header takes no room: its actions float at the top right of what
   * follows (inside Twake Space, no band above the conversation).
   */
  isFloating?: boolean
  /**
   * The header floats over what scrolls under it (a room, D914, updated by
   * D915): no background, no border, no title pill; a blur that fades out on
   * every edge sits behind the title zone alone (`title-blur`) and a text
   * shadow keeps the title readable; only what it holds takes the pointer,
   * the rest lets it through to the messages beneath.
   */
  isTransparent?: boolean
  /**
   * The avatar, the title and the subtitle open the details of the view
   * (the info of a room); `titleActionLabel` says what a press does.
   */
  onTitleClick?: () => void
  /**
   * A press on the empty part of the bar calls `onTitleClick` too (a folded
   * thread window). Off by default: the header of a room has an
   * `onTitleClick` that must not fire beside its title.
   */
  isBarClickable?: boolean
  titleActionLabel?: string
  /**
   * Drawn in place of the title while it is not known; the title stays the
   * accessible name of the heading, read by screen readers only.
   */
  titlePlaceholder?: ReactNode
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
  titlePlaceholder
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
      // The empty part of the bar acts as the title does (a mouse shortcut:
      // the keyboard has the title button). A press on any button, link or
      // menu inside keeps its own action, so nothing toggles twice. A target
      // outside the header (a MUI menu backdrop in a portal bubbles through
      // the React tree) is ignored.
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
      {navigation}
      {/* Takes the row up to the actions; what it holds may be narrower. In
          a floating header the title keeps ~96 px beside its avatar: the pill
          of the pin, with a basis of its own, is what gives way */}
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
            // Floating over the blur behind the title (D915): no pill, a soft
            // shadow on the text keeps it readable over the messages
            ...(isTransparent
              ? {
                  position: 'relative',
                  // No isolation: the blur must see the messages behind it.
                  // The blur is z 0; the other children are flex items, so
                  // z 1 puts them above it without changing their position
                  '& > :not([data-testid="title-blur"])': { zIndex: 1 },
                  textShadow: '0 1px 2px rgba(255,255,255,.6)',
                  ...theme.applyStyles('dark', {
                    textShadow: '0 1px 2px rgba(0,0,0,.4)'
                  })
                }
              : {}),
            ...(onTitleClick
              ? {
                  // The button of the title covers the avatar and the
                  // subtitle too, and its hover them alone: as wide as they
                  // are, as tall (no vertical padding: it would reach the
                  // border of the 48 px header), nothing moved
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
          {isTransparent ? (
            // Blur behind the title zone only (D915): the box reaches past the
            // zone and the radial mask (closest-side) is fully transparent at
            // its edges, so no edge shows. More room on the right: a long fade
            <Box
              aria-hidden
              data-testid="title-blur"
              sx={{
                position: 'absolute',
                inset: '-16px -120px -20px -24px',
                zIndex: 0,
                pointerEvents: 'none',
                backdropFilter: 'blur(14px)',
                WebkitBackdropFilter: 'blur(14px)',
                backgroundColor: theme.alpha(
                  theme.vars.palette.background.default,
                  0.7
                ),
                maskImage:
                  'radial-gradient(closest-side, #000 60%, transparent)',
                WebkitMaskImage:
                  'radial-gradient(closest-side, #000 60%, transparent)'
              }}
            />
          ) : null}
          {avatar}
          <Box sx={isTitleHidden ? visuallyHidden : { flex: 1, minWidth: 0 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
              {titleMark}
              <Typography
                variant="h5"
                component={level === 1 ? 'h1' : 'h2'}
                noWrap
                // A name in Arabic keeps its start, the ellipsis at its end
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
                  // A button in the heading, not around it: a heading may not
                  // sit in a button; its area stretches over the whole block
                  <Box
                    component="button"
                    type="button"
                    data-testid="pane-title-button"
                    // The name stays the title (that of the heading too); what a
                    // press does is its description
                    aria-describedby={titleActionLabel ? actionId : undefined}
                    onClick={onTitleClick}
                    sx={{
                      all: 'unset',
                      cursor: 'pointer',
                      // A target of 24 px at least (WCAG 2.5.8)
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
                // The grey of the secondary line of a room row
                // minHeight: an empty line (D466, a direct message not yet
                // known) keeps its height, so the header does not jump
                sx={{
                  color: theme.vars.palette.text.secondary,
                  minHeight: '1lh',
                  // A link in the subtitle ellipsises inside the line. noWrap
                  // clips overflow, so its focus ring is drawn inside the box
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
