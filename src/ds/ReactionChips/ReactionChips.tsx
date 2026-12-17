import { Fragment, type ReactElement } from 'react'

import { Icon } from '@linagora/twake-icons'
import { Box, Tooltip, type Theme } from '@linagora/twake-mui'

import { capitalisedName } from '@/ds/capitalisedName'
import { Smiley } from '@/ds/icons'
import { pressable } from '@/ds/motion'
import { rem } from '@/ds/rem'
import { formatCount, tabularNums } from '@/ds/text'

export interface ReactionChip {
  key: string
  count: number
  isOwn: boolean
  label: string
  reactors?: readonly Reactor[]
}

export interface Reactor {
  id: string
  name: string
}

const MAX_CHIPS = 12

const MAX_NAMES = 6
const NAMES_WHEN_MORE = 5

const PILL = {
  all: 'unset',
  boxSizing: 'border-box',
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  minWidth: 24,
  height: 24,
  px: 0.75,
  gap: 0.5,
  borderRadius: '12px',
  border: 1,
  borderColor: 'divider',
  backgroundColor: 'background.paper',
  fontSize: rem(13),
  fontWeight: 500,
  lineHeight: 1,
  ...tabularNums,
  ...pressable,
  '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main' }
}

const OWN_PILL = {
  borderColor: 'primary.main',
  backgroundColor: (theme: Theme): string =>
    `color-mix(in srgb, ${theme.vars.palette.primary.main} 16%, ${theme.vars.palette.background.paper})`
}

function Names({ reactors }: { reactors: readonly Reactor[] }): ReactElement {
  const names = [
    ...new Map(reactors.map(reactor => [reactor.id, reactor.name])).values()
  ]
  const shown =
    names.length > MAX_NAMES ? names.slice(0, NAMES_WHEN_MORE) : names
  const others = names.length - shown.length
  return (
    <>
      {shown.map((name, index) => (
        <Fragment key={index}>
          {index > 0 && ', '}
          <Box
            component="span"
            className={capitalisedName(name)}
            sx={{ display: 'inline-block' }}
          >
            {name}
          </Box>
        </Fragment>
      ))}
      {others > 0 ? ` +${String(others)}` : null}
    </>
  )
}

export function ReactionChips({
  reactions,
  onToggle,
  isFlat = false,
  onAdd,
  addLabel
}: {
  reactions: readonly ReactionChip[]
  onToggle: (key: string) => void
  isFlat?: boolean
  onAdd?: (anchor: HTMLElement) => void
  addLabel?: string
}): ReactElement | null {
  if (reactions.length === 0) return null
  const shown = reactions.slice(0, MAX_CHIPS)
  const hidden = reactions.length - shown.length
  return (
    <Box
      data-testid="reactions"
      sx={{
        display: 'inline-flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 0.5,
        fontSize: rem(13),
        ...tabularNums
      }}
    >
      {shown.map(reaction => (
        <Tooltip
          key={reaction.key}
          title={
            reaction.reactors?.length ? (
              <Names reactors={reaction.reactors} />
            ) : (
              ''
            )
          }
          placement="top"
          enterDelay={500}
          enterNextDelay={500}
          describeChild
        >
          <Box
            component="button"
            type="button"
            data-testid="reaction"
            aria-label={reaction.label}
            aria-pressed={reaction.isOwn}
            sx={[PILL, reaction.isOwn && OWN_PILL]}
            onClick={() => {
              onToggle(reaction.key)
            }}
          >
            <span>{reaction.key}</span>
            {isFlat || reaction.count > 1 ? (
              <span>{formatCount(reaction.count)}</span>
            ) : null}
          </Box>
        </Tooltip>
      ))}
      {hidden > 0 ? <span>{`+${formatCount(hidden)}`}</span> : null}
      {isFlat && onAdd ? (
        <Box
          component="button"
          type="button"
          data-testid="reaction-add"
          aria-label={addLabel}
          sx={PILL}
          onClick={event => {
            onAdd(event.currentTarget)
          }}
        >
          <Icon icon={Smiley} size={14} />
        </Box>
      ) : null}
    </Box>
  )
}
