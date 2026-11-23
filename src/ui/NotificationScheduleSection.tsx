import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import {
  Button,
  Checkbox,
  FormControlLabel,
  FormGroup,
  Switch,
  TextField
} from '@linagora/twake-mui'

import {
  nextScheduleChange,
  type NotificationSchedule
} from '@/domain/notificationSchedule'
import { useDense } from '@/ds/Density/Density'
import {
  SettingHelper,
  SettingsSection
} from '@/ds/SettingsSection/SettingsSection'
import { Stack } from '@/ds/Stack/Stack'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'
import { showToast } from './toasts'
import { useI18n } from './useI18n'

const ISO_DAYS = [1, 2, 3, 4, 5, 6, 7]

/** The zone of this browser: what each save writes (Clément, 2026-11-20). */
const browserZone = (): string =>
  Intl.DateTimeFormat().resolvedOptions().timeZone

/** What the switch offers an account that never had a schedule. */
const officeHours = (timezone: string): NotificationSchedule => ({
  enabled: false,
  timezone,
  days: [1, 2, 3, 4, 5],
  start: '09:00',
  end: '18:00'
})

/**
 * No edit, and the saved schedule is already in the zone of this browser: a
 * browser moved elsewhere may save at once, to write its zone (D768).
 */
const isUnchanged = (
  draft: NotificationSchedule | null,
  saved: NotificationSchedule | null | undefined
): boolean => draft === null && (!saved || saved.timezone === browserZone())

/** The name of an ISO day in the language of the app (16/11/2026 is a Monday). */
const dayName = (lang: string, day: number): string =>
  new Intl.DateTimeFormat(lang, { weekday: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(2026, 10, 15 + day))
  )

/**
 * The schedule of the account and the unsaved edits of the form.
 *
 * How it works: the saved schedule comes from a TanStack query that
 * LiveUpdates refetches at each sync, so another device's change shows at
 * once; the edits live in a local `draft` (null: none) that a sync never
 * overwrites, dropped once a save succeeded. Each save writes the zone of
 * the browser; a refusal says so in a toast and keeps the edits.
 */
function useScheduleForm(): {
  /** Null: none; undefined: not read (yet), or unreadable. */
  saved: NotificationSchedule | null | undefined
  /** What the form shows: the edits, else the saved one, else office hours. */
  shown: NotificationSchedule
  edit: (change: Partial<NotificationSchedule>) => void
  /**
   * Nothing to save: no edit and the saved zone is the browser's, no day, or
   * a save on its way.
   */
  cannotSave: boolean
  isSaving: boolean
  save: () => void
} {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const queryKey = chatKeys.notificationSchedule(accountKey)
  const { data: saved, isSuccess } = useQuery({
    queryKey,
    queryFn: () => app.notifications.fetchNotificationSchedule()
  })
  const [draft, setDraft] = useState<NotificationSchedule | null>(null)
  const mutation = useMutation({
    mutationFn: (schedule: NotificationSchedule) =>
      app.notifications.saveNotificationSchedule(schedule, 'pointer'),
    onSuccess: async result => {
      if (!result.ok) {
        showToast({
          message: t('notifications.schedule.failed'),
          isError: true
        })
        return
      }
      // The saved schedule is read back before the edits go, so the form
      // does not flash the former hours
      await queryClient.invalidateQueries({ queryKey })
      setDraft(null)
    }
  })
  const shown = draft ?? saved ?? officeHours(browserZone())
  return {
    saved: isSuccess ? saved : undefined,
    shown,
    edit: change => {
      setDraft({ ...shown, ...change })
    },
    cannotSave:
      isUnchanged(draft, saved) ||
      (shown.enabled && shown.days.length === 0) ||
      mutation.isPending,
    isSaving: mutation.isPending,
    save: () => {
      mutation.mutate({ ...shown, timezone: browserZone() })
    }
  }
}

/**
 * « Notification schedule » of Settings › Notifications (D768): the days and
 * hours the user is told, kept in the account data by « Save » (no autosave),
 * the edits kept by `useScheduleForm`. The client never silences anything: a
 * module of Synapse turns the master push rule on outside the hours, the app
 * goes quiet on it (D652).
 *
 * Shown only where the homeserver applies it (well-known `quiet_hours`,
 * D768): elsewhere nothing would act on the schedule.
 *
 * Used by: NotificationSettings.
 */
export function NotificationScheduleSection(): ReactElement | null {
  const { app } = useChatApp()
  return app.quietHoursEnabled ? <ScheduleSection /> : null
}

/** The section itself, once the homeserver applies schedules. */
function ScheduleSection(): ReactElement {
  const { t } = useI18n()
  const size = useDense() ? 'small' : 'medium'
  const { saved, shown, edit, cannotSave, isSaving, save } = useScheduleForm()

  return (
    <SettingsSection title={t('notifications.schedule.title')}>
      <FormControlLabel
        disabled={saved === undefined || isSaving}
        control={
          <Switch
            size={size}
            checked={shown.enabled}
            slotProps={{
              input: { 'data-testid': 'notification-schedule' } as object
            }}
            onChange={(_event, checked) => {
              edit({ enabled: checked })
            }}
          />
        }
        label={t('notifications.schedule.switch')}
      />
      {saved?.enabled ? <ScheduleNow schedule={saved} /> : null}
      {shown.enabled ? (
        <ScheduleFields schedule={shown} onChange={edit} />
      ) : null}
      {saved === undefined ? null : <ScheduleZone saved={saved} />}
      <Stack direction="row">
        <Button
          variant="contained"
          size={size}
          data-testid="notification-schedule-save"
          disabled={cannotSave}
          onClick={save}
        >
          {t('notifications.schedule.save')}
        </Button>
      </Stack>
    </SettingsSection>
  )
}

/** The days, a box each, and the native time fields of the start and the end. */
function ScheduleFields({
  schedule,
  onChange
}: {
  schedule: NotificationSchedule
  onChange: (change: Partial<NotificationSchedule>) => void
}): ReactElement {
  const { t, lang } = useI18n()
  const size = useDense() ? 'small' : 'medium'
  const toggle = (day: number, isOn: boolean): void => {
    const others = schedule.days.filter(listed => listed !== day)
    onChange({ days: isOn ? [...others, day] : others })
  }
  return (
    <>
      <FormGroup row role="group" aria-label={t('notifications.schedule.days')}>
        {ISO_DAYS.map(day => (
          <FormControlLabel
            key={day}
            control={
              <Checkbox
                size={size}
                checked={schedule.days.includes(day)}
                slotProps={{
                  input: {
                    'data-testid': 'notification-schedule-day'
                  } as object
                }}
                onChange={event => {
                  toggle(day, event.target.checked)
                }}
              />
            }
            label={dayName(lang, day)}
          />
        ))}
      </FormGroup>
      <Stack direction="row" gap={2} wrap>
        {(['start', 'end'] as const).map(edge => (
          <TextField
            key={edge}
            type="time"
            size="small"
            label={t(`notifications.schedule.${edge}`)}
            value={schedule[edge]}
            slotProps={{
              inputLabel: { shrink: true },
              htmlInput: {
                'data-testid': `notification-schedule-${edge}`
              } as object
            }}
            onChange={event => {
              onChange({ [edge]: event.target.value })
            }}
          />
        ))}
      </Stack>
      {schedule.days.length === 0 ? (
        <SettingHelper role="status">
          {t('notifications.schedule.noDay')}
        </SettingHelper>
      ) : null}
    </>
  )
}

/**
 * « The schedule pauses notifications at 18:00 » / « … resumes notifications
 * Monday at 09:00 », in the wall time of the saved schedule. It describes the
 * schedule, never the state of the account: the module or a bell set by hand
 * may differ (D768). Nothing when the hours never change.
 */
function ScheduleNow({
  schedule
}: {
  schedule: NotificationSchedule
}): ReactElement | null {
  const { t, lang } = useI18n()
  // ponytail: the instant of the opening of the page; the line goes stale
  // at an edge passed while the page stays open (a minute timer if it matters)
  const [now] = useState(() => new Date())
  const change = nextScheduleChange(schedule, now)
  if (change === null) return null
  const verb = change.isWithin ? 'pauses' : 'resumes'
  return (
    <SettingHelper role="status">
      {t(`notifications.schedule.${verb}${change.isToday ? 'At' : 'On'}`, {
        time: change.time,
        day: dayName(lang, change.day)
      })}
    </SettingHelper>
  )
}

/**
 * The zone of the hours: the saved one, and the one a save would write when
 * the browser is elsewhere.
 */
function ScheduleZone({
  saved
}: {
  saved: NotificationSchedule | null
}): ReactElement {
  const { t } = useI18n()
  const here = browserZone()
  return (
    <SettingHelper>
      {saved && saved.timezone !== here
        ? t('notifications.schedule.zoneMoved', {
            saved: saved.timezone,
            here
          })
        : t('notifications.schedule.zone', { zone: here })}
    </SettingHelper>
  )
}
