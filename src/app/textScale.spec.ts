import { createTheme } from '@mui/material/styles'

import { scaleText } from './textScale'

describe('scaleText', () => {
  const theme = createTheme({ typography: { body1: { fontSize: 16 } } })

  it('scales the type ramp and pxToRem', () => {
    const large = scaleText(theme, 1.15)
    expect(large.typography.body1.fontSize).toBeCloseTo(18.4)
    expect(large.typography.pxToRem(16)).toBe(theme.typography.pxToRem(18.4))
    expect(large.palette).toBe(theme.palette)
  })

  it('keeps the theme at the normal size', () => {
    expect(scaleText(theme, 1)).toBe(theme)
  })
})
