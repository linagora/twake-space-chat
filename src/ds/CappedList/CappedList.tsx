// Local design system: a list held to a fifth of the screen, with a button
// that shows the rest (the categories of the room list). Candidate for
// twake-ui.
import {
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode
} from 'react'

import { Box, Button } from '@linagora/twake-mui'

export interface CappedListProps {
  children: ReactNode
  /** « Show more », then « Show less » once open. */
  labels: { more: string; less: string }
}

export function CappedList({
  children,
  labels
}: CappedListProps): ReactElement {
  const ref = useRef<HTMLDivElement>(null)
  const [isOpen, setIsOpen] = useState(false)
  const [isCut, setIsCut] = useState(false)
  useLayoutEffect(() => {
    const box = ref.current
    if (!box || isOpen) return
    const update = (): void => {
      setIsCut(box.scrollHeight > box.clientHeight + 1)
    }
    update()
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
    observer?.observe(box)
    if (box.firstElementChild) observer?.observe(box.firstElementChild)
    return () => {
      observer?.disconnect()
    }
  }, [isOpen])
  return (
    <>
      <Box
        ref={ref}
        data-testid="capped-list"
        sx={{
          maxHeight: isOpen ? 'none' : '20vh',
          overflow: 'hidden',
          // In the scrolling column of the list (a flex column) a box with
          // overflow hidden would shrink to nothing once the sections pass
          // the screen, its rooms unreachable
          flexShrink: 0
        }}
      >
        {children}
      </Box>
      {isCut || isOpen ? (
        <Button
          size="small"
          aria-expanded={isOpen}
          data-testid="capped-list-toggle"
          onClick={() => {
            setIsOpen(open => !open)
          }}
          sx={{ mx: 1 }}
        >
          {isOpen ? labels.less : labels.more}
        </Button>
      ) : null}
    </>
  )
}
