/** @jest-environment jsdom */
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { TextEncoder } from 'node:util'

import { cleanup, waitFor } from '@testing-library/react'
import { type ReactElement } from 'react'

import { Dialog } from '@linagora/twake-mui'

import { I18nProvider } from '@/app/i18n'
import { CallInvite } from '@/ds/CallInvite/CallInvite'
import { Spotlight } from '@/ds/Spotlight/Spotlight'
import { aMessage } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp } from '@/test/renderInChatApp'

import { AddMembersDialog } from './AddMembersDialog'
import { AssistantPrivacyDialog } from './AssistantPrivacyDialog'
import { ConfirmDialog } from './ConfirmDialog'
import { InviteDialog } from './InviteDialog'
import { MessageDialogs } from './MessageDialogs'
import { NewContactDialog } from './NewContactDialog'
import { PollDialog } from './PollDialog'
import { ReasonDialog } from './ReasonDialog'
import { ShortcutsDialog } from './ShortcutsDialog'
import { StatusDialog } from './StatusDialog'
import { VerifyDeviceDialog } from './VerifyDeviceDialog'
import { staticIdOr } from './analyticsCapture'

/*
 * Need of 2026-11-09 (Clément): « every page viewed is tracked ». A dialog
 * closed sends `dialog_left` with the test id of its root, the element MUI
 * puts on the body (`watchDialogs`); a dialog whose root has none, or one
 * that is not static, is counted as `unknown`, and nobody can tell it from
 * the others. So every dialog carries a static id on its root, never named
 * after a room, a person or a text.
 */

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))
// react-router ships as ES modules only
jest.mock('react-router', () => ({
  useNavigate: () => jest.fn(),
  useLocation: () => ({ pathname: '/', search: '', key: 'k' }),
  useSearchParams: () => [new URLSearchParams(), jest.fn()]
}))

// Lowercase, so that a leak would still pass the rule of a static id
const ROOM = '!zorgroom:zorghs'
const FIXTURES = /zorg|quillon|vexmira/
const message = aMessage({
  id: '$zorgevent',
  senderId: '@quillon:zorghs',
  senderName: 'quillon',
  text: 'vexmira'
})
const none = (): void => undefined

// jsdom has none: the QR code of the invitation encodes its link
Object.assign(globalThis, { TextEncoder })

/** Shows a dialog in the app, the search bars of twake-mui translated. */
function show(dialog: ReactElement): void {
  renderInChatApp(
    <I18nProvider lang="en">{dialog}</I18nProvider>,
    new InMemoryChatRepository({})
  )
}

/**
 * The id `dialog_left` would send for the dialog on screen: the one of the
 * child of the body MUI gives the class `MuiDialog-root`, never of an
 * element inside it.
 */
async function reportedId(): Promise<string> {
  const root = await waitFor(() => {
    const found = document.body.querySelector(':scope > .MuiDialog-root')
    if (!found) throw new Error('no dialog on the body')
    return found
  })
  return staticIdOr(root.getAttribute('data-testid'))
}

afterEach(cleanup)

describe('every dialog names itself on its root', () => {
  it('reads the id on the root of a dialog that has one (what the cases below rely on)', async () => {
    show(
      <Dialog open data-testid="control-dialog" aria-label="vexmira">
        <p>vexmira</p>
      </Dialog>
    )

    expect(await reportedId()).toBe('control-dialog')
  })

  it.each<[string, () => ReactElement]>([
    [
      'AddMembersDialog',
      () => (
        <AddMembersDialog
          roomId={ROOM}
          memberIds={new Set()}
          onClose={none}
          onInvited={none}
        />
      )
    ],
    [
      'AssistantPrivacyDialog',
      () => <AssistantPrivacyDialog roomId={ROOM} onClose={none} />
    ],
    ['InviteDialog', () => <InviteDialog onClose={none} />],
    [
      'MessageDialogs › report',
      () => (
        <MessageDialogs
          roomId={ROOM}
          dialog={{ kind: 'report', message }}
          onClose={none}
          onDone={none}
          onFailed={none}
        />
      )
    ],
    [
      'MessageDialogs › forward',
      () => (
        <MessageDialogs
          roomId={ROOM}
          dialog={{ kind: 'forward', message }}
          onClose={none}
          onDone={none}
          onFailed={none}
        />
      )
    ],
    [
      'MessageDialogs › versions',
      () => (
        <MessageDialogs
          roomId={ROOM}
          dialog={{ kind: 'versions', message }}
          onClose={none}
          onDone={none}
          onFailed={none}
        />
      )
    ],
    [
      'NewContactDialog',
      () => <NewContactDialog onClose={none} onAdded={none} />
    ],
    [
      'PollDialog',
      () => <PollDialog roomId={ROOM} onClose={none} onFailed={none} />
    ],
    ['ShortcutsDialog', () => <ShortcutsDialog onClose={none} />],
    ['StatusDialog', () => <StatusDialog onClose={none} />],
    ['VerifyDeviceDialog', () => <VerifyDeviceDialog open onClose={none} />]
  ])('%s', async (_name, dialog) => {
    show(dialog())

    const id = await reportedId()

    expect(id).not.toBe('unknown')
    expect(id).not.toMatch(FIXTURES)
  })

  // Three dialogs counted under one id would be counted as one (derived
  // from the need: each page viewed is told apart)
  it('MessageDialogs › report, forward and versions are told apart', async () => {
    const ids: string[] = []
    for (const kind of ['report', 'forward', 'versions'] as const) {
      show(
        <MessageDialogs
          roomId={ROOM}
          dialog={{ kind, message }}
          onClose={none}
          onDone={none}
          onFailed={none}
        />
      )
      ids.push(await reportedId())
      cleanup()
    }

    expect(new Set(ids).size).toBe(3)
  })
})

// One component, many dialogs (leave, block, delete…): the caller names it,
// by `data-testid` as the other components of `ds/` take it
// (`FloatingWindow`, `CallWindow`, `FilterChips`)
describe('a shared dialog carries the id its caller gives', () => {
  it.each<[string, (id: string) => ReactElement]>([
    [
      'ConfirmDialog',
      id => (
        <ConfirmDialog
          data-testid={id}
          open
          title="zorgroom"
          text="vexmira"
          confirmLabel="ok"
          onConfirm={none}
          onClose={none}
        />
      )
    ],
    [
      'ReasonDialog',
      id => (
        <ReasonDialog
          data-testid={id}
          title="zorgroom"
          text="vexmira"
          label="reason"
          confirmLabel="ok"
          onConfirm={none}
          onClose={none}
        />
      )
    ],
    [
      'Spotlight',
      id => (
        <Spotlight
          data-testid={id}
          label="Spotchat"
          placeholder="Search"
          value=""
          onChange={none}
          onKeyDown={none}
          inputRef={null}
          inputProps={{}}
          hints={[]}
          onClose={none}
        >
          <p>vexmira</p>
        </Spotlight>
      )
    ],
    [
      'CallInvite',
      id => (
        <CallInvite
          data-testid={id}
          open
          name="quillon"
          avatar={null}
          subtitle="is calling you"
          declineLabel="Decline"
          answerLabel="Answer"
          onDecline={none}
          onAnswer={none}
        />
      )
    ]
  ])('%s', async (_name, dialog) => {
    show(dialog('leave-room-confirm'))

    expect(await reportedId()).toBe('leave-room-confirm')
  })
})

/*
 * The dialogs a spec cannot open without the whole screen around them (the
 * rename of a device in SecuritySettings, the deletion of one's own message
 * in useMessageActions) and the ones yet to come: read in the sources. Every
 * `<Dialog` of the app gives its root a `data-testid`, on the tag itself (not
 * in `slotProps`, which reaches the paper); a literal one is static. Every
 * use of a shared dialog passes one.
 */
describe('in the sources', () => {
  const SRC = join(__dirname, '..')

  function sources(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) return entry.name === 'test' ? [] : sources(path)
      return entry.name.endsWith('.tsx') && !entry.name.endsWith('.spec.tsx')
        ? [path]
        : []
    })
  }

  /**
   * Each opening tag `<Name …>` of the file, with its attributes at the top
   * level only: whatever sits inside braces (`slotProps`, handlers) is
   * replaced by `{}`.
   */
  function openingTags(
    file: string,
    name: string
  ): { line: number; attributes: string }[] {
    const text = readFileSync(file, 'utf8')
    const tags: { line: number; attributes: string }[] = []
    const start = new RegExp(`<${name}(?=[\\s>])`, 'g')
    for (let found = start.exec(text); found; found = start.exec(text)) {
      let depth = 0
      let attributes = ''
      let at = found.index + found[0].length
      for (; at < text.length; at++) {
        const char = text.charAt(at)
        if (char === '{') {
          if (depth === 0) attributes += '{'
          depth++
        } else if (char === '}') {
          depth--
          if (depth === 0) attributes += '}'
        } else if (depth === 0) {
          if (char === '>') break
          attributes += char
        }
      }
      tags.push({
        line: text.slice(0, found.index).split('\n').length,
        attributes
      })
      start.lastIndex = at
    }
    return tags
  }

  /** `file:line` of each tag whose root id is missing or not static. */
  function withoutStaticId(name: string): string[] {
    return sources(SRC).flatMap(file =>
      openingTags(file, name)
        .filter(({ attributes }) => {
          const id = /(?:^|\s)data-testid=(?:"([^"]*)"|'([^']*)'|(\{\}))/.exec(
            attributes
          )
          if (!id) return true
          const literal = id[1] ?? id[2]
          // An expression: the id its caller gives, checked at the caller
          return literal !== undefined && staticIdOr(literal) === 'unknown'
        })
        .map(({ line }) => `${relative(SRC, file)}:${String(line)}`)
    )
  }

  it('every <Dialog gives its root a static test id', () => {
    expect(withoutStaticId('Dialog')).toEqual([])
  })

  it.each(['ConfirmDialog', 'ReasonDialog', 'Spotlight', 'CallInvite'])(
    'every <%s is given a static test id',
    name => {
      expect(withoutStaticId(name)).toEqual([])
    }
  )

  it('finds the dialogs it reads (what the cases above rely on)', () => {
    expect(
      sources(SRC).flatMap(file => openingTags(file, 'Dialog')).length
    ).toBeGreaterThan(20)
  })
})
