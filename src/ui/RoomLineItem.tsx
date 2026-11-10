import { useState, type ReactElement } from 'react'

import { Box, Button } from '@linagora/twake-mui'

import { type RoomLine as Line } from '@/domain/roomLine'
import { RoomLine } from '@/ds/RoomLine/RoomLine'

import { useI18n } from './useI18n'

/**
 * A small grey line among the messages: who created, added, renamed or left
 * (UX-1). A run folded into one says how many and opens on a button.
 */
export function RoomLineItem({ line }: { line: Line }): ReactElement {
  const { t } = useI18n()
  const [isOpen, setIsOpen] = useState(false)
  const text = (one: Exclude<Line, { kind: 'group' }>): string =>
    t(`roomLine.${one.kind}`, {
      actor: one.actorName,
      target: one.targetName ?? '',
      name: one.name ?? ''
    })
  return (
    <RoomLine>
      {line.kind === 'group' ? (
        <>
          {t('roomLine.changes', { count: line.lines.length })}{' '}
          <Button
            size="small"
            aria-expanded={isOpen}
            data-testid="room-line-toggle"
            onClick={() => {
              setIsOpen(open => !open)
            }}
          >
            {t(isOpen ? 'roomLine.showLess' : 'roomLine.showMore')}
          </Button>
          {isOpen
            ? line.lines.map(one =>
                one.kind === 'group' ? null : (
                  <Box key={one.id}>{text(one)}</Box>
                )
              )
            : null}
        </>
      ) : (
        text(line)
      )}
    </RoomLine>
  )
}
