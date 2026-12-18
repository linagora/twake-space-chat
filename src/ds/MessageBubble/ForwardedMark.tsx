import { type ComponentProps, type ReactElement } from 'react'

import { Icon, Warn } from '@linagora/twake-icons'
import { Typography } from '@linagora/twake-mui'

import { Forward } from '@/ds/icons'

function BubbleMark({
  label,
  icon,
  testId,
  color,
  isItalic
}: {
  label: string | null | undefined
  icon: ComponentProps<typeof Icon>['icon']
  testId: string
  color: string
  isItalic?: boolean
}): ReactElement | null {
  if (!label) return null
  return (
    <Typography
      variant="caption"
      component="div"
      color={color}
      data-testid={testId}
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 0.5,
        mb: 0.25,
        fontStyle: isItalic ? 'italic' : undefined
      }}
    >
      <Icon icon={icon} size={14} aria-hidden />
      {label}
    </Typography>
  )
}

export function ForwardedMark({
  label
}: {
  label: string | null | undefined
}): ReactElement | null {
  return (
    <BubbleMark
      label={label}
      icon={Forward}
      testId="message-forwarded-mark"
      color="text.secondary"
      isItalic
    />
  )
}

export function ShieldMark({
  label
}: {
  label: string | null | undefined
}): ReactElement | null {
  return (
    <BubbleMark
      label={label}
      icon={Warn}
      testId="message-shield-mark"
      color="warning.main"
    />
  )
}
