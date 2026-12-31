import { type ComponentProps, type ReactElement } from 'react'

const BUTTON = { width: 30, height: 30, padding: 0, border: 0 } as const

export function IdleRowButton({
  label,
  ...props
}: Omit<ComponentProps<'button'>, 'style' | 'type'> & {
  label: string
}): ReactElement {
  return <button type="button" aria-label={label} style={BUTTON} {...props} />
}
