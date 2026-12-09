// Local design system: the button of a row of people, light blue under the
// pointer and once picked, as a conversation of the room list (RoomRow):
// its grey last activity stays readable in the dark theme, where it is not
// on the grey hover of MUI. Candidate for twake-ui.
import { type ReactElement } from 'react'

import {
  ListItemButton,
  useTheme,
  type ListItemButtonProps
} from '@linagora/twake-mui'

import { CAN_HOVER } from '@/ds/hover'

export function PickRowButton({
  sx,
  ...props
}: ListItemButtonProps & { 'data-testid'?: string }): ReactElement {
  const theme = useTheme()
  return (
    <ListItemButton
      {...props}
      sx={[
        {
          [CAN_HOVER]: {
            '&:hover': {
              backgroundColor: theme.alpha(
                theme.vars.palette.primary.main,
                0.06
              )
            }
          },
          // eslint-disable-next-line no-restricted-syntax -- harmless: the selected row has the same colour with or without a hover
          '&.Mui-selected, &.Mui-selected:hover': {
            backgroundColor: theme.alpha(theme.vars.palette.primary.main, 0.12)
          }
        },
        ...[sx ?? []].flat()
      ]}
    />
  )
}
