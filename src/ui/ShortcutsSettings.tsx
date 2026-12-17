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

const REFUSAL_HELPER = { role: 'alert', 'data-testid': 'shortcut-error' }

const withLabel = (shortcut: Shortcut, key: string, alt: boolean): Shortcut =>
  !alt && isKeyLabel(key) ? { ...shortcut, label: key } : shortcut

const takeKeyboard = (input: HTMLInputElement | null): void => {
  input?.focus()
}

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
  onDone: (outcome: 'saved' | 'cancelled') => void
  onLeave: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const [refusal, setRefusal] = useState<string | null>(null)
  const record = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Tab') return
    const pressed = shortcutOf(event.nativeEvent, IS_MAC)
    if (!pressed) return
    event.preventDefault()
    event.stopPropagation()
    if (event.key === 'Escape') {
      onDone('cancelled')
      return
    }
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
        formHelperText: refusal ? REFUSAL_HELPER : undefined
      }}
    />
  )
}

const KEY_SLOT = '11.25rem'
const ACTIONS = '14rem'
const CONTROLS = `min(100%, calc(${KEY_SLOT} + ${ACTIONS} + var(--twake-spacing)))`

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
  onRecord: (isOn: boolean) => void
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const change: RefObject<HTMLButtonElement | null> = useRef(null)
  const startedByKeyboard = useRef(false)
  const finishRecording = (outcome: 'saved' | 'cancelled'): void => {
    onRecord(false)
    if (startedByKeyboard.current || outcome === 'cancelled')
      change.current?.focus()
  }
  const shortcut = bindings[action]
  return (
    <Stack
      direction="row"
      align="center"
      wrap
      gap={1}
      data-testid={`shortcut-${action}`}
    >
      <Stack basis="11.5rem">
        <Typography variant="body2">{t(`shortcuts.${action}`)}</Typography>
      </Stack>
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
            aria-label={`${t('shortcuts.change')}: ${t(`shortcuts.${action}`)}`}
            onMouseDown={event => {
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
