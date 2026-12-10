// Local design system: a call in a conversation: the grid of the people and
// shared screens, and the controls under it. Candidate for twake-ui.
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
  /** « Pierre », « Pierre (screen) ». */
  name: string
  /** The video, or null to show the avatar. */
  video: ReactNode
  avatar: ReactNode
  isSpeaking: boolean
  /** « Microphone off », read with the name. */
  statusLabel: string | null
  /** A mark on the tile (a raised hand); its meaning is in `statusLabel`. */
  mark?: ReactNode
  /** A shared screen: shown whole, never cropped, and on the stage. */
  isScreen?: boolean
}

export interface CallStageControl {
  label: string
  icon: ReactNode
  /** On/off controls (microphone, camera, screen); absent for an action. */
  isPressed?: boolean
  /** Red: hang up, or a microphone or a camera that is off. */
  isDanger?: boolean
  /** Waiting for the browser or the call server: not clickable again. */
  isBusy?: boolean
  onClick: () => void
  'data-testid'?: string
  /** A small arrow beside the control, opening a menu of its options. */
  menu?: CallStageControlMenu
}

interface CallStageControlMenu {
  label: string
  'data-testid': string
  /**
   * Reads what the menu lists: it opens with it, in its place above the
   * arrow; a menu that grows once open would run under the screen.
   */
  load: () => Promise<(close: () => void) => ReactNode>
}

/** The tint of a control at rest: red, faint when off, lighter when on. */
function tintAtRest(
  control: CallStageControl,
  palette: { error: { main: string }; common: { white: string } }
): string {
  if (control.isDanger) return palette.error.main
  return alpha(palette.common.white, control.isPressed === false ? 0.08 : 0.24)
}

/** The arrow of a control and its menu, opening above: the controls are low. */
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
        // Its items are drawn by a component of the caller: the focus goes
        // to the list, the arrow keys walk them
        disableAutoFocusItem
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
        transformOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        {opened?.content(close)}
      </Menu>
    </>
  )
}

/** The gap between two tiles, in px (`gap: 1` of the theme). */
const TILE_GAP = 8
/** The width of a tile in the row under a shared screen, in px. */
const STRIP_TILE_WIDTH = 200

/**
 * The width of the largest 16:9 tiles that fit `count` tiles in a box of
 * `width` × `height`, trying every number of columns.
 */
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

/**
 * Writes the tile width on the grid as a CSS custom property, straight to
 * the DOM: a pull of the window changes it at every pixel, and a React
 * render (with a new Emotion class per width) is too slow for that. The
 * filling rule of `CallStage` reads it; React never sets `style` on the grid,
 * so it never erases it.
 */
function writeTileWidth(
  grid: HTMLElement,
  count: number,
  size: { width: number; height: number }
): void {
  grid.style.setProperty(
    '--call-tile-width',
    `${String(tileWidth(count, size.width, size.height))}px`
  )
  // Measured: the tiles stop growing and take their width (unmeasured,
  // they grow from 280px and wrap)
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
  /** Names the region: « Call ». */
  label: string
  /** The name of the bar of buttons, another than the one of the call. */
  controlsLabel: string
  tiles: readonly CallStageTile[]
  controls: readonly CallStageControl[]
  /** Above the grid: what the call server says (recording), the captions. */
  banner?: ReactNode
  /** The media is encrypted end to end: said to the tests, shown later. */
  isEncrypted?: boolean
  /**
   * Takes all the height it is given, the videos as large as they fit
   * (a call beside the conversation); otherwise above it, its height capped.
   * `always`: at every width, the call alone in a small frame.
   */
  fills?: boolean | 'always'
}): ReactElement {
  const theme = useTheme()
  const filling = (style: object): object =>
    fills === 'always'
      ? style
      : fills
        ? { [theme.breakpoints.up('md')]: style }
        : {}
  // Its reverse. The sx of MUI writes a nested rule (`& > li`) after the
  // media queries: one written at the root would win over a filling one
  const notFilling = (style: object): object =>
    fills === 'always'
      ? {}
      : fills
        ? { [theme.breakpoints.down('md')]: style }
        : style
  // The size of the grid, to give the tiles the largest size that fits
  const grid = useRef<HTMLUListElement>(null)
  const measured = useRef<{ width: number; height: number } | null>(null)
  const count = useRef(tiles.length)
  // A tile added or removed changes the width with no resize of the grid
  useLayoutEffect(() => {
    count.current = tiles.length
    if (grid.current && measured.current)
      writeTileWidth(grid.current, tiles.length, measured.current)
  }, [tiles.length])
  useEffect(() => {
    const element = grid.current
    // The observer of the window that draws the grid, not of the page: a
    // call popped out (PipCall) lives in another document, and an observer
    // delivers with the rendering of its own document, late or never there
    const Observer = element?.ownerDocument.defaultView?.ResizeObserver
    if (!element || !Observer) return
    // contentRect is fractional: clientWidth rounds 611.7 up to 612, the
    // tiles sized for 612 do not fit and the last one wraps
    const observer = new Observer(([entry]) => {
      // Written before the paint of this frame, so the tiles never show the
      // old size in the new grid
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
  // A shared screen takes the stage, the people a row under it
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
      {/* The tiles wrap on as many rows as it takes. Filling, they take
          the largest size at which they all fit, or a shared screen all
          the room above a row of the others; otherwise the list scrolls.
          Reached by the keyboard, to scroll it (WCAG 2.1.1) */}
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
          // safe: an overflowing column stays reachable from its top
          alignContent: 'safe center',
          gap: `${String(TILE_GAP)}px`,
          overflowX: 'hidden',
          overflowY: 'auto',
          // Above the conversation: never more than half the screen
          maxHeight: '50dvh',
          ...notFilling({ '& > li': { flex: '1 0 160px', maxWidth: 480 } }),
          '&:focus-visible': { outline: 2, outlineOffset: 2 },
          // ponytail: above the conversation (a phone), a shared screen
          // stays one tile of the list
          ...filling(
            stage
              ? {
                  flex: 1,
                  minHeight: 0,
                  maxHeight: 'none',
                  display: 'grid',
                  gridTemplateRows: 'minmax(0, 1fr) auto',
                  // The row of the people between two free columns: the
                  // screen spans them all, its width never set by the row
                  gridTemplateColumns: `minmax(0, 1fr) repeat(${String(Math.max(tiles.length - 1, 1))}, minmax(0, ${String(STRIP_TILE_WIDTH)}px)) minmax(0, 1fr)`,
                  '& > li': { maxWidth: 'none' },
                  // The first of the row after the free column, the others
                  // follow it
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
                  // Not measured yet (or no ResizeObserver): wide tiles that
                  // wrap; measured, `writeTileWidth` sets the two properties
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
              // Inside the tile: a tile alone fills the grid, which clips
              outlineOffset: -3,
              '& video': {
                width: '100%',
                height: '100%',
                objectFit: tile.isScreen ? 'contain' : 'cover'
              },
              // The own camera, as in a mirror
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
                // As far as the right edge, with the same margin (D632)
                maxWidth: 'calc(100% - 16px)',
                px: 0.75,
                borderRadius: 1,
                color: theme.palette.common.white,
                backgroundColor: alpha(theme.palette.common.black, 0.6)
              }}
            >
              {/* A long name gives way, the status after it stays (D632) */}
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
        // Wraps in a small frame rather than pushing its last buttons out
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          gap: 1.5
        }}
      >
        {controls.map(control => (
          <Box
            // Not the label: it changes with the state, and a new button
            // would lose the focus of the keyboard
            key={control['data-testid'] ?? control.label}
            sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.25 }}
          >
            <IconAction
              label={control.label}
              aria-pressed={control.isPressed}
              aria-busy={control.isBusy}
              // Not `disabled`: the button just pressed would lose the focus
              // of the keyboard (WCAG 2.4.3); a press while busy does nothing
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
                  // A tap leaves the tint that tells on from off (D634)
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
