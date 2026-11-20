// Local design system: a pane that takes files dropped on it, with a veil
// saying so while they are dragged over. Candidate for twake-ui.
import {
  useRef,
  useState,
  type DragEvent,
  type ReactElement,
  type ReactNode
} from 'react'

import { Box, Typography, useTheme } from '@linagora/twake-mui'

import { EASE_OUT } from '../motion'

const hasFiles = (event: DragEvent): boolean =>
  event.dataTransfer.types.includes('Files')

export function DropZone({
  label,
  onDrop,
  disabled = false,
  children
}: {
  /** « Drop to send ». */
  label: string
  onDrop: (files: File[]) => void
  /** When true the pane takes no drop: no veil, the browser keeps its default. */
  disabled?: boolean
  children: ReactNode
}): ReactElement {
  const theme = useTheme()
  // CSS variables: the colours follow the light or dark scheme
  const palette = theme.vars.palette
  const [isOver, setIsOver] = useState(false)
  // dragenter / dragleave fire for every child crossed: count them
  const depth = useRef(0)
  const accepts = (event: DragEvent): boolean => !disabled && hasFiles(event)

  return (
    <Box
      data-testid="drop-zone"
      sx={{
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        flex: 1,
        minWidth: 0,
        minHeight: 0
      }}
      onDragEnter={event => {
        if (!accepts(event)) return
        depth.current += 1
        setIsOver(true)
      }}
      onDragLeave={event => {
        if (!accepts(event)) return
        depth.current = Math.max(0, depth.current - 1)
        if (depth.current === 0) setIsOver(false)
      }}
      onDragOver={event => {
        if (accepts(event)) event.preventDefault()
      }}
      onDrop={event => {
        if (!accepts(event)) return
        event.preventDefault()
        depth.current = 0
        setIsOver(false)
        onDrop([...event.dataTransfer.files])
      }}
    >
      {children}
      {/* Always there: shown and hidden by a transition, which a file moving
          over one child after another retargets instead of restarting */}
      <Box
        aria-hidden
        data-testid="drop-overlay"
        sx={{
          opacity: isOver ? 1 : 0,
          transform: isOver ? 'none' : 'scale(0.98)',
          visibility: isOver ? 'visible' : 'hidden',
          transition: isOver
            ? `opacity 150ms ${EASE_OUT}, transform 150ms ${EASE_OUT}`
            : `opacity 100ms ${EASE_OUT}, transform 100ms ${EASE_OUT}, visibility 0s 100ms`,
          position: 'absolute',
          inset: 8,
          zIndex: 3,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          border: 2,
          borderStyle: 'dashed',
          borderColor: 'primary.main',
          borderRadius: 4,
          backgroundColor: theme.alpha(palette.primary.main, 0.08),
          pointerEvents: 'none'
        }}
      >
        <Typography variant="h6" color="primary">
          {label}
        </Typography>
      </Box>
    </Box>
  )
}
