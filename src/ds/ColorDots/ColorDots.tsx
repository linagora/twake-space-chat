// Local design system: one colour picked among the Drive palette (`COLORS`
// of twake-mui), as Telegram picks the colour of a folder. The `ColorList`
// of twake-mui draws the same dots but gives them no name (axe: a button
// without a name) and no checked state: this one is a radio group.
// Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Check, CrossSmall, Icon } from '@linagora/twake-icons'
import { Box, ButtonBase, COLORS } from '@linagora/twake-mui'

import { useDense } from '@/ds/Density/Density'

export function ColorDots({
  label,
  value,
  noneLabel,
  labelFor,
  onChange,
  palette = COLORS,
  'data-testid': testId
}: {
  /** Names the group. */
  label: string
  /** The colour picked, or undefined for none. */
  value: string | undefined
  /** Names the first dot, which takes the colour away; no such dot without it. */
  noneLabel?: string
  /** Names a dot: its place in the palette, a hex says nothing aloud. */
  labelFor: (index: number) => string
  onChange: (color: string | undefined) => void
  /** The colours offered; the Drive palette of twake-mui by default. */
  palette?: readonly string[]
  'data-testid'?: string
}): ReactElement {
  // The 48 px dots of the Figma colour picker (Twake [Matrix] 37196:22613),
  // 40 px in the compact view: above the 24 px target of WCAG 2.2 AA
  const size = useDense() ? 40 : 48
  const dot = (
    color: string | undefined,
    name: string,
    index: number
  ): ReactElement => {
    const isChecked = value?.toUpperCase() === color?.toUpperCase()
    return (
      <ButtonBase
        key={color ?? 'none'}
        role="radio"
        aria-checked={isChecked}
        aria-label={name}
        data-testid={`${testId ?? 'color'}-${String(index)}`}
        onClick={() => {
          onChange(color)
        }}
        sx={{
          width: size,
          height: size,
          borderRadius: '50%',
          flexShrink: 0,
          // The picked one shows a tick, legible on light and dark dots
          color: theme =>
            color ? theme.palette.getContrastText(color) : 'text.secondary',
          backgroundColor: color ?? 'transparent',
          // A thin ring tells the dot from the page, dark ones in the dark
          // scheme too
          boxShadow: theme => `inset 0 0 0 1px ${theme.vars.palette.divider}`,
          '&.Mui-focusVisible': {
            outline: '2px solid',
            outlineColor: 'primary.main',
            outlineOffset: 4
          }
        }}
      >
        {isChecked && color ? (
          <Icon icon={Check} size={size / 2} />
        ) : color ? null : (
          <Icon icon={CrossSmall} size={size / 2} />
        )}
      </ButtonBase>
    )
  }
  return (
    <Box
      role="radiogroup"
      aria-label={label}
      data-testid={testId}
      sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, p: 0.5 }}
    >
      {noneLabel === undefined ? null : dot(undefined, noneLabel, 0)}
      {palette.map((color, index) =>
        dot(color, labelFor(index + 1), index + 1)
      )}
    </Box>
  )
}
