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
  label: string
  value: string | undefined
  noneLabel?: string
  labelFor: (index: number) => string
  onChange: (color: string | undefined) => void
  palette?: readonly string[]
  'data-testid'?: string
}): ReactElement {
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
          color: theme =>
            color ? theme.palette.getContrastText(color) : 'text.secondary',
          backgroundColor: color ?? 'transparent',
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
