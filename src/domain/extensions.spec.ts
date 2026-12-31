import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

import { PERSONALIZED_TYPE, STORAGE_KEYS } from './extensions'

const SRC = join(__dirname, '..')

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return sources(path)
    return /\.tsx?$/.test(name) && !/\.(spec|d)\.tsx?$/.test(name) ? [path] : []
  })
}

describe('the registry of extensions', () => {
  const files = sources(SRC).filter(path => !path.endsWith('extensions.ts'))

  it('is the only place that names a Twake or MSC type', () => {
    const found = files.flatMap(path =>
      (
        readFileSync(path, 'utf8').match(
          /['"](app\.twake\.[\w.]+|org\.matrix\.msc[\w.]+)/g
        ) ?? []
      ).map(literal => `${path.slice(SRC.length)}: ${literal}`)
    )
    expect(found.filter(f => !f.includes('simplified_msc3575'))).toEqual([])
  })

  it('declares every key of the browser storage', () => {
    const declared = new Set<string>(Object.values(STORAGE_KEYS))
    const found = files.flatMap(
      path => readFileSync(path, 'utf8').match(/'twake-chat\.[\w:.-]+'/g) ?? []
    )
    expect(found.filter(f => !declared.has(f.slice(1, -1)))).toEqual([])
  })

  it('keeps every key of the browser storage at the name already on the disks of the users', () => {
    expect(STORAGE_KEYS).toEqual({
      rooms: 'twake-chat.rooms:',
      contactNames: 'twake-chat.contact-names:',
      display: 'twake-chat.display',
      shortcuts: 'twake-chat.shortcuts',
      foldedSpaces: 'twake-chat.folded-spaces',
      foldedSections: 'twake-chat.folded-sections',
      roomListView: 'twake-chat.room-list-view',
      forumHideDone: 'twake-chat.forum-hide-done',
      driveReopen: 'twake-chat.drive-reopen',
      question: 'twake-chat.question',
      answered: 'twake-chat.answered:',
      draft: 'twake-chat.draft:',
      draftsChannel: 'twake-chat.drafts',
      localLanguage: 'twake-chat.local-language',
      localTheme: 'twake-chat.local-theme',
      themeMode: 'mui-mode',
      devRevealed: 'twake-chat.dev.revealed',
      devMeetIframe: 'twake-chat.dev.meetIframe',
      recentEmojis: 'twake-chat.recent-emojis',
      personalized: 'twake-chat.personalized',
      seenDevices: 'twake-chat.seenDevices:',
      verifyBannerDismissed: 'twake-chat.verify-banner-dismissed:',
      callDevice: 'twake-chat.call-device.',
      callBackground: 'twake-chat.call-background',
      answerCall: 'twake-chat.answer-call',
      ssoState: 'twake-chat.sso-state',
      returnTo: 'twake-chat.return-to',
      noAutoSignIn: 'twake-chat.no-auto-sign-in',
      sessionEnded: 'twake-chat.session-ended',
      signInUser: 'twake-chat.sign-in-user',
      takeOver: 'twake-chat.take-over',
      twakeSsoTried: 'twake-chat.twake-sso-tried',
      teamsTab: 'twake-chat.teams-tab',
      teamsPusher: 'twake-chat.teams-pusher:',
      teamsHomeserver: 'twake-chat.teams-homeserver:',
      notifications: 'twake-chat.notifications',
      notificationPromptSnoozed: 'twake-chat.notification-prompt-snoozed',
      workerFiles: 'twake-chat.worker-files',
      openRoom: 'twake-chat.open-room',
      closeCall: 'twake-chat.close-call',
      mediaToken: 'twake-chat.media-token',
      mediaTokenRequest: 'twake-chat.media-token-request',
      thumbnailCache: 'twake-chat.thumbnails:',
      ring: 'twake-chat.ring',
      analyticsVisit: 'twake-chat.analytics-visit',
      analyticsSnapshot: 'twake-chat.analytics-snapshot'
    })
  })

  it('gives no two storage keys the same name', () => {
    expect(new Set(Object.values(STORAGE_KEYS)).size).toBe(
      Object.keys(STORAGE_KEYS).length
    )
  })

  it('names the account data of the steps of the first-run dialog seen', () => {
    expect(PERSONALIZED_TYPE).toBe('app.twake.chat.personalized')
  })
})
