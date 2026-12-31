import { type ComponentProps, type ReactElement } from 'react'

import { roomRowHeight } from './RoomRow'

const BUTTON = { width: 30, height: 30, padding: 0, border: 0 } as const

export function RoomRowPlace({
  depth,
  isDense,
  selectId
}: {
  depth: number
  isDense: boolean
  selectId: string
}): ReactElement {
  return (
    <li
      aria-hidden
      data-select-id={selectId}
      style={{ height: roomRowHeight(depth, isDense), listStyle: 'none' }}
    />
  )
}

export function IdleRowButton({
  label,
  ...props
}: Omit<ComponentProps<'button'>, 'style' | 'type'> & {
  label: string
}): ReactElement {
  return <button type="button" aria-label={label} style={BUTTON} {...props} />
}
