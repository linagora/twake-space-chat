import { type ReactElement } from 'react'

import {
  Box,
  IconButton,
  Tooltip,
  type IconButtonProps,
  type Theme
} from '@linagora/twake-mui'

export type IconActionProps = Omit<IconButtonProps, 'title'> & {
  label: string
  tooltip?: string
  href?: string
  target?: string
  rel?: string
}

const PLACEMENT =
  /^(order|alignSelf|flex|flexGrow|flexShrink|flexBasis|m[trblxy]?|margin.*)$/

type ButtonSx = IconButtonProps['sx']
type StyleObject = Exclude<
  ButtonSx,
  readonly unknown[] | ((theme: Theme) => unknown) | null | undefined
>
const isStyleObject = (sx: ButtonSx): sx is StyleObject =>
  typeof sx === 'object' && sx !== null && !Array.isArray(sx)

function splitPlacement(sx: ButtonSx): {
  box: StyleObject
  button: ButtonSx
} {
  if (!isStyleObject(sx)) return { box: {}, button: sx }
  const entries = Object.entries(sx)
  return {
    box: Object.fromEntries<unknown>(
      entries.filter(([key]) => PLACEMENT.test(key))
    ),
    button: Object.fromEntries<unknown>(
      entries.filter(([key]) => !PLACEMENT.test(key))
    )
  }
}

export function IconAction({
  label,
  tooltip,
  sx,
  ...props
}: IconActionProps): ReactElement {
  const { box, button } = splitPlacement(sx)
  return (
    <Tooltip
      title={tooltip ?? label}
      describeChild
      slotProps={{
        popper: {
          sx: {
            '&[data-popper-reference-hidden]': {
              visibility: 'hidden',
              pointerEvents: 'none'
            }
          }
        }
      }}
    >
      <Box component="span" sx={{ display: 'inline-flex', ...box }}>
        <IconButton aria-label={label} sx={button} {...props} />
      </Box>
    </Tooltip>
  )
}
