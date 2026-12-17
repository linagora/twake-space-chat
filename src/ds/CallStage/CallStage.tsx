import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode
} from 'react'

import { Icon } from '@linagora/twake-icons'
import { alpha, Box, Menu, Typography, useTheme } from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'
import { MiddleCut } from '@/ds/MiddleCut/MiddleCut'
import { CANNOT_HOVER } from '@/ds/hover'
import { ExpandMore } from '@/ds/icons'

export interface CallStageTile {
  id: string
  name: string
  video: ReactNode
  avatar: ReactNode
  isSpeaking: boolean
  statusLabel: string | null
  mark?: ReactNode
  isScreen?: boolean
}

export interface CallStageControl {
  label: string
  icon: ReactNode
  isPressed?: boolean
  isDanger?: boolean
  isBusy?: boolean
  onClick: () => void
  'data-testid'?: string
  menu?: CallStageControlMenu
}

interface CallStageControlMenu {
  label: string
  'data-testid': string
  load: () => Promise<(close: () => void) => ReactNode>
}

function tintAtRest(
  control: CallStageControl,
  palette: { error: { main: string }; common: { white: string } }
): string {
  if (control.isDanger) return palette.error.main
  return alpha(palette.common.white, control.isPressed === false ? 0.08 : 0.24)
}

function ControlMenu({ menu }: { menu: CallStageControlMenu }): ReactElement {
  const theme = useTheme()
  const [opened, setOpened] = useState<{
    anchor: HTMLElement
    content: (close: () => void) => ReactNode
  } | null>(null)
  const close = (): void => {
    setOpened(null)
  }
  return (
    <>
      <IconAction
        label={menu.label}
        aria-haspopup="menu"
        aria-expanded={opened !== null}
        data-testid={menu['data-testid']}
        onClick={event => {
          const anchor = event.currentTarget
          void (async (): Promise<void> => {
            const content = await menu.load()
            setOpened({ anchor, content })
          })()
        }}
        sx={{
          width: 24,
          height: 24,
          color: theme.palette.common.white,
          '&:hover': {
            backgroundColor: alpha(theme.palette.common.white, 0.32),
            [CANNOT_HOVER]: { backgroundColor: 'transparent' }
          }
        }}
      >
        <Icon
          icon={ExpandMore}
          size={16}
          style={{ transform: 'rotate(180deg)' }}
        />
      </IconAction>
      <Menu
        anchorEl={opened?.anchor}
        open={opened !== null}
        onClose={close}
        disableAutoFocusItem
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
        transformOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        {opened?.content(close)}
      </Menu>
    </>
  )
}

const TILE_GAP = 8
const STRIP_TILE_WIDTH = 200

export function tileWidth(
  count: number,
  width: number,
  height: number,
  gap = TILE_GAP
): number {
  let best = 0
  for (let columns = 1; columns <= Math.max(count, 1); columns++) {
    const rows = Math.ceil(count / columns)
    best = Math.max(
      best,
      Math.min(
        (width - gap * (columns - 1)) / columns,
        ((height - gap * (rows - 1)) / rows) * (16 / 9)
      )
    )
  }
  return Math.max(Math.floor(best), 0)
}

function writeTileWidth(
  grid: HTMLElement,
  count: number,
  size: { width: number; height: number }
): void {
  grid.style.setProperty(
    '--call-tile-width',
    `${String(tileWidth(count, size.width, size.height))}px`
  )
  grid.style.setProperty('--call-tile-grow', '0')
  grid.style.setProperty('--call-tile-basis', 'auto')
}

export function CallStage({
  label,
  controlsLabel,
  tiles,
  controls,
  banner,
  isEncrypted,
  fills = false
}: {
  label: string
  controlsLabel: string
  tiles: readonly CallStageTile[]
  controls: readonly CallStageControl[]
  banner?: ReactNode
  isEncrypted?: boolean
  fills?: boolean | 'always'
}): ReactElement {
  const theme = useTheme()
  const filling = (style: object): object =>
    fills === 'always'
      ? style
      : fills
        ? { [theme.breakpoints.up('md')]: style }
        : {}
  const notFilling = (style: object): object =>
    fills === 'always'
      ? {}
      : fills
        ? { [theme.breakpoints.down('md')]: style }
        : style
  const grid = useRef<HTMLUListElement>(null)
  const measured = useRef<{ width: number; height: number } | null>(null)
  const count = useRef(tiles.length)
  useLayoutEffect(() => {
    count.current = tiles.length
    if (grid.current && measured.current)
      writeTileWidth(grid.current, tiles.length, measured.current)
  }, [tiles.length])
  useEffect(() => {
    const element = grid.current
    const Observer = element?.ownerDocument.defaultView?.ResizeObserver
    if (!element || !Observer) return
    const observer = new Observer(([entry]) => {
      if (!entry) return
      measured.current = {
        width: entry.contentRect.width,
        height: entry.contentRect.height
      }
      writeTileWidth(element, count.current, measured.current)
    })
    observer.observe(element)
    return () => {
      observer.disconnect()
    }
  }, [])
  const stage = tiles.find(tile => tile.isScreen)
  const shown = stage ? [stage, ...tiles.filter(tile => tile !== stage)] : tiles
  return (
    <Box
      component="section"
      aria-label={label}
      data-testid="call-stage"
      data-encrypted={
        isEncrypted === undefined ? undefined : String(isEncrypted)
      }
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: 1.5,
        p: 1.5,
        backgroundColor: theme.palette.grey[900],
        color: theme.palette.common.white,
        ...filling({ flex: 1, minHeight: 0, minWidth: 0 })
      }}
    >
      {banner}
      <Box
        component="ul"
        ref={grid}
        data-testid="call-grid"
        tabIndex={0}
        aria-label={label}
        sx={{
          listStyle: 'none',
          m: 0,
          p: 0,
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          alignContent: 'safe center',
          gap: `${String(TILE_GAP)}px`,
          overflowX: 'hidden',
          overflowY: 'auto',
          maxHeight: '50dvh',
          ...notFilling({ '& > li': { flex: '1 0 160px', maxWidth: 480 } }),
          '&:focus-visible': { outline: 2, outlineOffset: 2 },
          ...filling(
            stage
              ? {
                  flex: 1,
                  minHeight: 0,
                  maxHeight: 'none',
                  display: 'grid',
                  gridTemplateRows: 'minmax(0, 1fr) auto',
                  gridTemplateColumns: `minmax(0, 1fr) repeat(${String(Math.max(tiles.length - 1, 1))}, minmax(0, ${String(STRIP_TILE_WIDTH)}px)) minmax(0, 1fr)`,
                  '& > li': { maxWidth: 'none' },
                  '& > li[data-stage] + li': { gridColumnStart: 2 },
                  '& > li[data-stage]': {
                    gridRow: 1,
                    gridColumn: '1 / -1',
                    width: '100%',
                    height: '100%',
                    minHeight: 0,
                    aspectRatio: 'auto'
                  }
                }
              : {
                  flex: 1,
                  minHeight: 0,
                  maxHeight: 'none',
                  '& > li': {
                    flex: 'var(--call-tile-grow, 1) 0 var(--call-tile-basis, 280px)',
                    width: 'var(--call-tile-width, auto)',
                    maxWidth: 'none'
                  }
                }
          )
        }}
      >
        {shown.map(tile => (
          <Box
            component="li"
            key={tile.id}
            data-testid="call-tile"
            data-stage={tile === stage ? '' : undefined}
            sx={{
              position: 'relative',
              aspectRatio: '16 / 9',
              borderRadius: 2,
              overflow: 'hidden',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: alpha(theme.palette.common.white, 0.08),
              outline: tile.isSpeaking
                ? `3px solid ${theme.palette.success.light}`
                : 'none',
              outlineOffset: -3,
              '& video': {
                width: '100%',
                height: '100%',
                objectFit: tile.isScreen ? 'contain' : 'cover'
              },
              '& video[data-mirrored="true"]': { transform: 'scaleX(-1)' }
            }}
          >
            {tile.video ?? tile.avatar}
            {tile.mark ? (
              <Box
                aria-hidden
                sx={{
                  position: 'absolute',
                  top: 6,
                  right: 8,
                  display: 'flex',
                  p: 0.5,
                  borderRadius: 1,
                  color: theme.palette.common.black,
                  backgroundColor: theme.palette.warning.light
                }}
              >
                {tile.mark}
              </Box>
            ) : null}
            <Typography
              variant="caption"
              sx={{
                position: 'absolute',
                left: 8,
                bottom: 6,
                maxWidth: 'calc(100% - 16px)',
                px: 0.75,
                borderRadius: 1,
                color: theme.palette.common.white,
                backgroundColor: alpha(theme.palette.common.black, 0.6)
              }}
            >
              <MiddleCut
                start={tile.name}
                end={tile.statusLabel ? ` · ${tile.statusLabel}` : ''}
              />
            </Typography>
          </Box>
        ))}
      </Box>
      <Box
        role="toolbar"
        aria-label={controlsLabel}
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          gap: 1.5
        }}
      >
        {controls.map(control => (
          <Box
            key={control['data-testid'] ?? control.label}
            sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.25 }}
          >
            <IconAction
              label={control.label}
              aria-pressed={control.isPressed}
              aria-busy={control.isBusy}
              aria-disabled={control.isBusy}
              data-testid={control['data-testid']}
              onClick={() => {
                if (!control.isBusy) control.onClick()
              }}
              sx={{
                width: 48,
                height: 48,
                color: theme.palette.common.white,
                backgroundColor: tintAtRest(control, theme.palette),
                '&:hover': {
                  backgroundColor: control.isDanger
                    ? theme.palette.error.dark
                    : alpha(theme.palette.common.white, 0.32),
                  [CANNOT_HOVER]: {
                    backgroundColor: tintAtRest(control, theme.palette)
                  }
                },
                '&.Mui-disabled': {
                  color: alpha(theme.palette.common.white, 0.6)
                }
              }}
            >
              {control.icon}
            </IconAction>
            {control.menu ? <ControlMenu menu={control.menu} /> : null}
          </Box>
        ))}
      </Box>
    </Box>
  )
}
