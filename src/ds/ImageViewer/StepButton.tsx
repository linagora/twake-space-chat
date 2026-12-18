import { type ReactElement, type ReactNode } from 'react'

import { IconAction } from '@/ds/IconAction/IconAction'
import { CANNOT_HOVER } from '@/ds/hover'

const DISC = 'rgba(0, 0, 0, 0.4)'

type Step = (input: 'pointer' | 'keyboard') => void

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
        '@media (pointer: coarse)': {
          position: 'absolute',
          top: '50%',
          transform: 'translateY(-50%)',
          [side]: 'calc(4px + env(safe-area-inset-' + side + ', 0px))',
          zIndex: 1,
          backgroundColor: DISC
        },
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
