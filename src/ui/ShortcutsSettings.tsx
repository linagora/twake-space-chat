import {
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type RefObject
} from 'react'

import { Button, TextField, Typography } from '@linagora/twake-mui'

import {
  checkShortcut,
  DEFAULT_SHORTCUTS,
  formatShortcut,
  isKeyLabel,
  sameShortcut,
  SHORTCUT_ACTIONS,
  shortcutOf,
  type KeyboardLayout,
  type Shortcut,
  type ShortcutAction,
  type ShortcutBindings,
  type ShortcutCheck
} from '@/domain/shortcuts'
import { Kbd } from '@/ds/Kbd/Kbd'
import { SettingHelper } from '@/ds/SettingsSection/SettingsSection'
import { Stack } from '@/ds/Stack/Stack'
import { IS_MAC } from '@/ds/platform'

import { inputOf } from './analyticsCapture'
import { useChatApp } from './chatAppContext'
import { useKeyboardLayout } from './keyboardLayout'
import {
  resetShortcut,
  saveShortcut,
  useShortcuts
} from './shortcutPreferences'
import { type Translate, useI18n } from './useI18n'

/** Why a key was refused, in the words of the user. */
function refusalText(
  check: Exclude<ShortcutCheck, { ok: true }>,
  t: Translate
): string {
  if (check.reason === 'taken')
    return t('shortcuts.taken', { action: t(`shortcuts.${check.takenBy}`) })
  return t(
    check.reason === 'reserved' ? 'shortcuts.reserved' : 'shortcuts.noModifier'
  )
}

/**
 * The helper text of a refused key. A constant, not written in the slot:
 * the slot type of twake-mui knows no `data-*` key in an object literal.
 */
const REFUSAL_HELPER = { role: 'alert', 'data-testid': 'shortcut-error' }

/**
 * What the key printed, kept for a browser that cannot say the layout
 * (`isKeyLabel`), never with Alt, which makes ⌥ on a Mac print another
 * character (⌥T is « † »).
 */
const withLabel = (shortcut: Shortcut, key: string, alt: boolean): Shortcut =>
  !alt && isKeyLabel(key) ? { ...shortcut, label: key } : shortcut

/** The recorder takes the keyboard as it shows: « Change » was pressed. */
const takeKeyboard = (input: HTMLInputElement | null): void => {
  input?.focus()
}

/**
 * The field that records the next key combination for `action`. It takes
 * the keyboard at once (a ref that focuses it) and stops each combination it reads
 * (preventDefault + stopPropagation), so that the listeners of the page
 * (Spotchat, useShortcutKeys) never see it. Tab goes through: no keyboard
 * trap. A refused key says why and waits for another; Escape gives up.
 *
 * The name of the action is the name of the field (`aria-label`): the row
 * shows it already. A refusal is the helper text of the field, in place of
 * « Press the new keys », marked `error` and spoken (`role="alert"`); the
 * TextField of twake-mui ties its helper text to the input
 * (`aria-describedby`) and sets `aria-invalid` from `error`.
 */
function ShortcutRecorder({
  action,
  bindings,
  layout,
  onDone,
  onLeave
}: {
  action: ShortcutAction
  bindings: ShortcutBindings
  layout: KeyboardLayout | undefined
  /** Saved or given up: the row stops recording. */
  onDone: (outcome: 'saved' | 'cancelled') => void
  /** The keyboard went elsewhere: given up, without moving it. */
  onLeave: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const [refusal, setRefusal] = useState<string | null>(null)
  const record = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Tab') return
    const pressed = shortcutOf(event.nativeEvent, IS_MAC)
    // A modifier alone: the user is reaching for the key
    if (!pressed) return
    event.preventDefault()
    event.stopPropagation()
    if (event.key === 'Escape') {
      onDone('cancelled')
      return
    }
    // With what it printed: the browser keys are refused by that character
    const shortcut = withLabel(pressed, event.key, event.altKey)
    const check = checkShortcut(shortcut, action, bindings, layout)
    if (!check.ok) {
      setRefusal(refusalText(check, t))
      return
    }
    saveShortcut(action, shortcut)
    app.tracking.trackUiAction({
      name: 'shortcut_changed',
      action,
      input: 'keyboard'
    })
    onDone('saved')
  }
  return (
    <TextField
      data-testid={`shortcut-recorder-${action}`}
      size="small"
      fullWidth
      inputRef={takeKeyboard}
      error={refusal !== null}
      helperText={refusal ?? t('shortcuts.press')}
      onBlur={onLeave}
      slotProps={{
        htmlInput: {
          'data-testid': 'shortcut-recorder-field',
          'aria-label': t(`shortcuts.${action}`),
          readOnly: true,
          onKeyDown: record
        },
        // Only a refusal is an alert: the hint is no news
        formHelperText: refusal ? REFUSAL_HELPER : undefined
      }}
    />
  )
}

/**
 * Fixed widths, the same on every row whatever it shows: the key (or the
 * recorder in its place), then « Change » and « Reset » (the widest pair,
 * German, takes 207 px). Every row breaks at the same widths: one line on a
 * desktop, the controls under the name together below about 600 px, the
 * buttons under the key on a 320 px phone.
 */
const KEY_SLOT = '11.25rem'
const ACTIONS = '14rem'
const CONTROLS = `min(100%, calc(${KEY_SLOT} + ${ACTIONS} + var(--twake-spacing)))`

/** One action: its name, its key or the recorder, « Change », « Reset ». */
function ShortcutRow({
  action,
  bindings,
  layout,
  isRecording,
  onRecord
}: {
  action: ShortcutAction
  bindings: ShortcutBindings
  layout: KeyboardLayout | undefined
  isRecording: boolean
  /** Starts recording this action (`true`) or stops (`false`). */
  onRecord: (isOn: boolean) => void
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const change: RefObject<HTMLButtonElement | null> = useRef(null)
  const startedByKeyboard = useRef(false)
  const finishRecording = (outcome: 'saved' | 'cancelled'): void => {
    onRecord(false)
    // Saving with a key press would give Change a focus ring even when
    // recording was started with a pointer. Return focus for keyboard users.
    if (startedByKeyboard.current || outcome === 'cancelled')
      change.current?.focus()
  }
  const shortcut = bindings[action]
  return (
    <Stack
      direction="row"
      align="center"
      // A phone: the buttons go under the name rather than past the edge
      wrap
      gap={1}
      data-testid={`shortcut-${action}`}
    >
      {/* Never narrower than its words (RU, DE on a phone): the key and the
          buttons wrap under it rather than over it */}
      <Stack basis="11.5rem">
        <Typography variant="body2">{t(`shortcuts.${action}`)}</Typography>
      </Stack>
      {/* One group that wraps under the name as a whole: every row puts its
          controls in the same place, recording or not */}
      <Stack direction="row" align="center" wrap gap={1} width={CONTROLS}>
        <Stack width={`min(100%, ${KEY_SLOT})`}>
          {isRecording ? (
            <ShortcutRecorder
              action={action}
              bindings={bindings}
              layout={layout}
              onDone={finishRecording}
              onLeave={() => {
                onRecord(false)
              }}
            />
          ) : (
            <Typography variant="body2" component="span">
              <Kbd wrap>{formatShortcut(shortcut, IS_MAC, layout)}</Kbd>
            </Typography>
          )}
        </Stack>
        {/* Reset after Change: Change never moves with it */}
        <Stack
          direction="row"
          align="center"
          gap={1}
          width={`min(100%, ${ACTIONS})`}
        >
          <Button
            ref={change}
            size="small"
            variant="outlined"
            data-testid={`shortcut-change-${action}`}
            // The visible word first, then which action (WCAG label in name)
            aria-label={`${t('shortcuts.change')}: ${t(`shortcuts.${action}`)}`}
            onMouseDown={event => {
              // Keep the recorder focused until this click can cancel it.
              // A blur before the click would close it and turn this into an open.
              if (isRecording && event.button === 0) event.preventDefault()
            }}
            onClick={event => {
              if (!isRecording)
                startedByKeyboard.current =
                  inputOf(event.nativeEvent) === 'keyboard'
              onRecord(!isRecording)
            }}
          >
            {t('shortcuts.change')}
          </Button>
          {sameShortcut(shortcut, DEFAULT_SHORTCUTS[action]) ? null : (
            <Button
              size="small"
              variant="text"
              data-testid={`shortcut-reset-${action}`}
              aria-label={`${t('shortcuts.reset')}: ${t(`shortcuts.${action}`)}`}
              onClick={event => {
                resetShortcut(action)
                app.tracking.trackUiAction({
                  name: 'shortcut_reset',
                  action,
                  input: inputOf(event.nativeEvent)
                })
                // The button goes: the keyboard stays in the row
                change.current?.focus()
              }}
            >
              {t('shortcuts.reset')}
            </Button>
          )}
        </Stack>
      </Stack>
    </Stack>
  )
}

/**
 * Settings › Shortcuts (Clément, 2026-11-20): the keys of Spotchat, of the
 * previous and next channel, of opening and closing a thread, each one
 * changed by « Change » (the next combination pressed) and given back by
 * « Reset ». The keys live on the device (shortcutPreferences), read with
 * useSyncExternalStore: a key saved works at once. Keys show as the user's
 * keyboard prints them (useKeyboardLayout). One action records at a
 * time, kept in local state here.
 *
 * Used by: SettingsScreen (section `shortcuts`).
 */
export function ShortcutsSettings(): ReactElement {
  const { t } = useI18n()
  const bindings = useShortcuts()
  const layout = useKeyboardLayout()
  const [recording, setRecording] = useState<ShortcutAction | null>(null)
  return (
    <Stack gap={1.5}>
      <SettingHelper>{t('shortcuts.help')}</SettingHelper>
      <Stack gap={2.5}>
        {SHORTCUT_ACTIONS.map(action => (
          <ShortcutRow
            key={action}
            action={action}
            bindings={bindings}
            layout={layout}
            isRecording={recording === action}
            onRecord={isOn => {
              setRecording(isOn ? action : null)
            }}
          />
        ))}
      </Stack>
    </Stack>
  )
}
