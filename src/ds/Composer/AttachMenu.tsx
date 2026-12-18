import { useRef, type ReactElement, type RefObject } from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import { Box } from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'
import { EASE_OUT } from '@/ds/motion'

import { CLOSE_ICON, useAttachLook } from './rowButton'
import { type ComposerLayout } from './types'
import { type PlusMenu } from './usePlusMenu'

function attachEach(
  files: FileList | null,
  onAttach: ((file: File) => void) | undefined
): void {
  for (const file of files ?? []) onAttach?.(file)
}

function useFileInput(
  given: RefObject<HTMLInputElement | null> | undefined
): RefObject<HTMLInputElement | null> {
  const own = useRef<HTMLInputElement>(null)
  return given ?? own
}

function PlusGlyph({
  layout,
  isOpen,
  look
}: {
  layout: ComposerLayout
  isOpen: boolean
  look: ReturnType<typeof useAttachLook>
}): ReactElement {
  if (layout !== 'compact')
    return (
      <Icon
        {...(isOpen
          ? { icon: Cross, size: CLOSE_ICON }
          : { icon: look.icon, size: look.iconSize })}
      />
    )
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        transform: isOpen ? 'rotate(45deg)' : 'rotate(0deg)',
        transition: `transform 200ms ${EASE_OUT}`,
        '@media (prefers-reduced-motion: reduce)': { transition: 'none' }
      }}
    >
      <Icon icon={look.icon} size={look.iconSize} />
    </Box>
  )
}

export function AttachMenu({
  attachLabel,
  closeLabel,
  disabled,
  onAttach,
  plus,
  fileInput: given,
  layout = 'new'
}: {
  fileInput?: RefObject<HTMLInputElement | null>
  layout?: ComposerLayout
  attachLabel: string
  closeLabel: string
  disabled: boolean
  onAttach?: (file: File) => void
  plus: PlusMenu
}): ReactElement {
  const fileInput = useFileInput(given)
  const { hasPanel, isOpen } = plus
  const look = useAttachLook(layout)
  return (
    <>
      <input
        ref={fileInput}
        type="file"
        hidden
        multiple
        data-testid="composer-file"
        onChange={event => {
          attachEach(event.target.files, onAttach)
          event.target.value = ''
        }}
      />
      {onAttach || hasPanel ? (
        <IconAction
          size="small"
          label={isOpen ? closeLabel : attachLabel}
          disabled={disabled}
          data-testid="composer-attach"
          sx={look.sx}
          {...(hasPanel && {
            'aria-haspopup': 'listbox',
            'aria-expanded': isOpen,
            'aria-controls':
              isOpen && plus.rows.length > 0 ? plus.id : undefined
          })}
          onClick={() => {
            if (hasPanel) plus.toggle()
            else fileInput.current?.click()
          }}
        >
          <PlusGlyph layout={layout} isOpen={isOpen} look={look} />
        </IconAction>
      ) : layout === 'compact' ? null : (
        <Box sx={{ width: 8 }} />
      )}
    </>
  )
}
