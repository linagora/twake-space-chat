import { useEffect, useRef, useState, type ReactElement } from 'react'
import { flushSync } from 'react-dom'

import { Dots, Icon } from '@linagora/twake-icons'

import { IconAction } from '@/ds/IconAction/IconAction'
import { IdleRowButton } from '@/ds/RoomRow/RoomRowAtRest'
import { useOpenedOnce } from '@/ds/useOpenedOnce'
import { watchLongPress } from '@/ds/watchLongPress'

import { RoomRowMenuPanel, type RoomRowMenuProps } from './RoomRowMenuPanel'
import { useI18n } from './useI18n'

function readShareLink(
  roomId: string,
  load: ((roomId: string) => Promise<string | null>) | undefined,
  setLink: (link: string | null) => void
): void {
  void load?.(roomId).then(link => {
    setLink(link)
    return link
  })
}

// A row at rest holds a bare button: the tooltip, the ripple and the menu of
// each row of a list of hundreds were most of what drawing it cost.
export function RoomRowMenu(props: RoomRowMenuProps): ReactElement {
  const { entry, loadShareLink } = props
  const { t } = useI18n()
  const [isEngaged, setIsEngaged] = useState(false)
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [point, setPoint] = useState<{ top: number; left: number } | null>(null)
  const marker = useRef<HTMLSpanElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const roomId = entry.room.id
  const loadLink = entry.room.kind === 'direct' ? undefined : loadShareLink
  const [link, setLink] = useState<string | null>(null)
  useEffect(() => {
    const row = marker.current?.closest('li')
    if (!row) return
    const openAt = (at: { top: number; left: number }): void => {
      setAnchor(null)
      setPoint(at)
      readShareLink(roomId, loadLink, setLink)
    }
    const onContextMenu = (event: MouseEvent): void => {
      event.preventDefault()
      openAt({ top: event.clientY, left: event.clientX })
    }
    row.addEventListener('contextmenu', onContextMenu)
    const stopWatching = watchLongPress(row, openAt)
    return () => {
      row.removeEventListener('contextmenu', onContextMenu)
      stopWatching()
    }
  }, [roomId, loadLink])
  useEffect(() => {
    const row = marker.current?.closest('li')
    if (isEngaged || !row) return
    // At once for a pointer: a press may follow in the same frame, and its
    // click is lost if the button changes between the two.
    const engage = (event: Event): void => {
      const hasFocus = document.activeElement === button.current
      if (event.type === 'focusin' && !hasFocus) {
        setIsEngaged(true)
        return
      }
      flushSync(() => {
        setIsEngaged(true)
      })
      if (hasFocus) button.current?.focus()
    }
    row.addEventListener('pointerenter', engage)
    row.addEventListener('focusin', engage)
    return () => {
      row.removeEventListener('pointerenter', engage)
      row.removeEventListener('focusin', engage)
    }
  }, [isEngaged])
  const isOpen = anchor !== null || point !== null
  const isMenuBuilt = useOpenedOnce(isOpen)
  const shared = {
    'aria-haspopup': 'menu',
    'aria-expanded': isOpen,
    'data-testid': 'room-row-menu',
    'data-open': isOpen
  } as const
  const label = t('rooms.options', { name: entry.room.name })
  const open = (): void => {
    flushSync(() => {
      setIsEngaged(true)
    })
    setAnchor(button.current)
    readShareLink(roomId, loadLink, setLink)
  }

  return (
    <>
      <span ref={marker} hidden />
      {isEngaged ? (
        <IconAction
          ref={button}
          size="small"
          label={label}
          {...shared}
          onClick={open}
        >
          <Icon icon={Dots} size={14} />
        </IconAction>
      ) : (
        <IdleRowButton ref={button} label={label} {...shared} onClick={open} />
      )}
      {isMenuBuilt ? (
        <RoomRowMenuPanel
          {...props}
          anchor={anchor}
          point={point}
          link={link}
          hasLink={loadLink !== undefined}
          close={() => {
            setAnchor(null)
            setPoint(null)
          }}
        />
      ) : null}
    </>
  )
}
