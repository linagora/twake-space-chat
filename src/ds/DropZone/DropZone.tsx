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
  label: string
  onDrop: (files: File[]) => void
  disabled?: boolean
  children: ReactNode
}): ReactElement {
  const theme = useTheme()
  const palette = theme.vars.palette
  const [isOver, setIsOver] = useState(false)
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
