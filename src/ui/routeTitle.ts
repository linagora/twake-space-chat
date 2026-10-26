import { CREATE_KINDS } from './createPath'
import type { Translate } from './useI18n'

/** The title of each section of the settings, as the screen names it. */
const SETTINGS_TITLES: Partial<Record<string, string>> = {
  account: 'profileSettings.title',
  accounts: 'accounts.title',
  notifications: 'notifications.title',
  appearance: 'settings.appearance',
  folders: 'folders.title',
  archive: 'archive.title',
  assistant: 'assistantSuggestions.title',
  security: 'devices.title',
  about: 'settings.about'
}

/** The name of the view the path shows, when it is not a room (RGAA 8.6). */
export function routeTitle(pathname: string, t: Translate): string | undefined {
  if (pathname === '/activity') return t('activity.title')
  if (pathname.startsWith('/settings')) {
    const section = /^\/settings\/([^/]+)/.exec(pathname)?.[1]
    return t(
      (section ? SETTINGS_TITLES[section] : undefined) ?? 'rooms.settings'
    )
  }
  // `/new`, `/new/<kind>`, `/rooms/<id>/new/<kind>`, under `/embed` too
  const create = /(?:^|\/)new(?:\/([^/]+))?\/?$/.exec(pathname)
  if (!create) return undefined
  const kind = create[1]
  return t(
    kind && CREATE_KINDS.some(known => known === kind)
      ? `create.new.${kind}`
      : 'create.hub'
  )
}
