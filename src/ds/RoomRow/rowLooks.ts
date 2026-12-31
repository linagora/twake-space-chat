import { type Theme } from '@linagora/twake-mui'

import { sxBy } from '@/ds/SxClasses'
import { CAN_HOVER, CANNOT_HOVER } from '@/ds/hover'
import { rem } from '@/ds/rem'
import { skipOffScreen } from '@/ds/skipOffScreen'
import { oneLine, tabularNums } from '@/ds/text'

export const ROW_PILL = {
  borderTopLeftRadius: '12px',
  borderTopRightRadius: '12px',
  borderBottomLeftRadius: '12px',
  borderBottomRightRadius: '12px'
}
export const MENU_BUTTON_WIDTH = 32
export const BESIDE_CHEVRON_ROOM = 9
export const CORNER = { position: 'absolute', right: -2, bottom: -2 } as const
export const AVATAR_SIZE = { top: 48, child: 32 }
export const ROW_LINE = { left: 32 + AVATAR_SIZE.top, right: 24 } as const
export const tint = (colour: string): string =>
  `linear-gradient(${colour}, ${colour})`

export const kindBadgeSx = sxBy((size: number) => ({
  ...CORNER,
  width: size,
  height: size,
  borderRadius: '50%',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  color: 'text.secondary',
  backgroundColor: 'background.paper',
  [CAN_HOVER]: {
    '.MuiListItemButton-root:hover &': {
      backgroundImage: (theme: Theme) => tint(theme.vars.palette.action.hover)
    },
    '.MuiListItemButton-root.Mui-selected:hover &': {
      backgroundImage: (theme: Theme) => tint(theme.vars.palette.action.focus)
    }
  },
  '.MuiListItemButton-root.Mui-selected &, .MuiListItemButton-root.Mui-focusVisible &':
    {
      backgroundImage: (theme: Theme) =>
        tint(theme.vars.palette.action.selected)
    }
}))

export const buttonSx = sxBy(
  (paddingLeft: number, paddingRight: number, minHeight: number) => ({
    gap: 1,
    pl: paddingLeft,
    pr: paddingRight,
    py: 0.5,
    minHeight,
    ...ROW_PILL,
    alignItems: 'center',
    WebkitTouchCallout: 'none',
    [CANNOT_HOVER]: { userSelect: 'none' },
    '&.Mui-selected': {
      backgroundColor: (theme: Theme) => theme.vars.palette.action.selected
    },
    '&[aria-busy="true"]': {
      cursor: 'progress',
      opacity: (theme: Theme) => theme.palette.action.disabledOpacity
    },
    [CAN_HOVER]: {
      '&.Mui-selected:hover': {
        backgroundColor: (theme: Theme) => theme.vars.palette.action.focus
      }
    }
  })
)

export const LOOK = {
  avatar: { position: 'relative', flexShrink: 0, display: 'flex' },
  text: { flex: 1, minWidth: 0 },
  firstLine: {
    display: 'flex',
    alignItems: 'baseline',
    gap: 1,
    fontSize: rem(14),
    lineHeight: 1.2
  },
  secondLine: { display: 'flex', alignItems: 'flex-start', gap: 1 },
  mark: {
    display: 'inline-flex',
    flexShrink: 0,
    alignSelf: 'center',
    color: 'text.secondary'
  },
  activeMark: {
    display: 'inline-flex',
    flexShrink: 0,
    alignSelf: 'center',
    color: 'action.active'
  },
  media: { display: 'inline-flex', verticalAlign: 'text-bottom', mr: 0.5 },
  tick: { display: 'flex' },
  contents: { display: 'contents' }
} as const

export const nameSx = sxBy((isBold: boolean, isAlone: boolean) => ({
  typography: 'body2',
  m: 0,
  ...oneLine,
  minWidth: 0,
  fontSize: rem(14),
  fontWeight: isBold ? 700 : 500,
  letterSpacing: '0.25px',
  color: 'text.primary',
  ...(isAlone && { alignSelf: 'center' })
}))

export const timeSx = sxBy((size: number) => ({
  typography: 'caption',
  m: 0,
  flexShrink: 0,
  ml: 'auto',
  fontWeight: 500,
  color: 'text.secondary',
  fontSize: rem(size),
  ...tabularNums
}))

export const previewSx = sxBy((size: number) => ({
  typography: 'caption',
  m: 0,
  ...oneLine,
  fontWeight: 500,
  color: 'text.secondary',
  fontSize: rem(size)
}))

export const menuSx = sxBy((right: number) => ({
  display: 'flex',
  position: 'absolute',
  right,
  top: '50%',
  transform: 'translateY(-50%)'
}))

export const rowSx = sxBy(
  (
    isAiry: boolean,
    height: number,
    buttonCount: number,
    isBesideChevron: boolean,
    besideRoom: number
  ) => {
    const menuRoom = `${String(MENU_BUTTON_WIDTH * buttonCount)}px`
    return {
      listStyle: 'none',
      position: 'relative',
      px: '8px',
      ...skipOffScreen(height),
      ...(isAiry && {
        'li + &::before': {
          content: '""',
          position: 'absolute',
          top: 0,
          ...ROW_LINE,
          borderTop: 1,
          borderColor: 'divider'
        }
      }),
      '& [data-row-menu]': { opacity: 0 },
      '& [data-row-menu]:has(:focus-visible), & [data-row-menu]:has([data-open="true"])':
        { opacity: 1, pointerEvents: 'auto' },
      '&:has([data-row-menu] :focus-visible) [data-gives-way], &:has([data-row-menu] [data-open="true"]) [data-gives-way]':
        { visibility: 'hidden' },
      '&:has([data-row-menu] :focus-visible) [data-row-text] ~ [data-gives-way], &:has([data-row-menu] [data-open="true"]) [data-row-text] ~ [data-gives-way]':
        { display: 'none' },
      '&:has([data-row-menu] :focus-visible) [data-row-text], &:has([data-row-menu] [data-open="true"]) [data-row-text]':
        { pr: menuRoom },
      [CANNOT_HOVER]: {
        '& [data-row-menu]': { opacity: 1 },
        '& [data-row-more]:not(:has([data-open="true"]))': {
          display: 'none'
        },
        '&:has([data-row-action]) [data-row-text]': {
          pr: `${String(MENU_BUTTON_WIDTH)}px`
        },
        '&:has([data-row-action]) [data-row-text] ~ [data-gives-way]': {
          mr: `${String(MENU_BUTTON_WIDTH)}px`
        },
        '&:has([data-beside-chevron] [data-gives-way]) [data-row-menu]': {
          right: `${String(besideRoom * 8 + 4)}px`
        }
      },
      [CAN_HOVER]: {
        '&:hover [data-row-menu]': { opacity: 1 },
        '&:hover:has([data-row-menu]) [data-gives-way]': {
          visibility: 'hidden'
        },
        '&:hover:has([data-row-menu]) [data-row-text] ~ [data-gives-way]': {
          display: 'none'
        },
        '&:hover:has([data-row-menu]) [data-row-text]': { pr: menuRoom },
        ...(isBesideChevron &&
          besideRoom > BESIDE_CHEVRON_ROOM && {
            '&:hover:has([data-row-menu]) .MuiListItemButton-root, &:has([data-row-menu] :focus-visible) .MuiListItemButton-root, &:has([data-row-menu] [data-open="true"]) .MuiListItemButton-root':
              { pr: BESIDE_CHEVRON_ROOM }
          })
      }
    }
  }
)
