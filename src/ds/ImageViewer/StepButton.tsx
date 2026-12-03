// Local design system: an arrow of the image viewer.
import { type ReactElement, type ReactNode } from 'react'

import { IconAction } from '@/ds/IconAction/IconAction'
import { CANNOT_HOVER } from '@/ds/hover'

const DISC = 'rgba(0, 0, 0, 0.4)'

type Step = (input: 'pointer' | 'keyboard') => void

/**
 * An arrow of the viewer (`side`: the edge it sits at over a touch screen).
 * Used by: ImageViewer. Disabled at an end with aria-disabled, not
 * `disabled`: a button that loses the focus drops it on the body, out of
 * the dialog, whose Escape then no longer closes it.
 */
export function StepButton({
  label,
  side,
  testId,
  onStep,
  icon
}: {
  label: string
  side: 'left' | 'right'
  testId: string
  onStep: Step | null
  icon: ReactNode
}): ReactElement {
  return (
    <IconAction
      label={label}
      data-testid={testId}
      aria-disabled={!onStep}
      sx={{
        opacity: onStep ? undefined : 0.38,
        // A touch screen: over the picture, which takes the whole width
        // (a swipe steps too); a mouse keeps the arrow beside it
        '@media (pointer: coarse)': {
          position: 'absolute',
          top: '50%',
          transform: 'translateY(-50%)',
          [side]: 'calc(4px + env(safe-area-inset-' + side + ', 0px))',
          zIndex: 1,
          backgroundColor: DISC
        },
        // A tap leaves :hover on and MUI then clears the disc: keep it
        '&:hover': { [CANNOT_HOVER]: { backgroundColor: DISC } }
      }}
      onClick={() => {
        onStep?.('pointer')
      }}
    >
      {icon}
    </IconAction>
  )
}
