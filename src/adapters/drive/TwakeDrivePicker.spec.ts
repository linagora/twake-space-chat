/** @jest-environment jsdom */
import { waitFor } from '@testing-library/react'

import { type IntentDocument } from 'cozy-interapp'

import { isShortcut, TwakeDrivePicker } from './TwakeDrivePicker'
import { WorkplaceStack } from './WorkplaceStack'
import { sso, stackAnswer, TOKEN_EXCHANGE } from './testing'

/** What the stack answers to create(): the picker reads none of it */
const INTENT: IntentDocument = {
  id: 'intent-1',
  attributes: { action: 'PICK', type: 'io.cozy.files' }
}

describe('TwakeDrivePicker', () => {
  it('is signed in only with an ID token of the SSO', async () => {
    const startLogin = jest.fn(() => Promise.resolve())
    let idToken: string | null = null
    const picker = new TwakeDrivePicker(
      new WorkplaceStack(
        'https://{localpart}-drive.twake.app',
        {
          getIdToken: () => idToken,
          getEmail: () => null,
          getWorkplaceFqdn: () => null,
          startLoginInPopup: startLogin,
          // No live SSO session: the sign-in goes on to the popup
          startLoginSilently: () => Promise.reject(new Error('login_required'))
        },
        'alice'
      )
    )
    expect(picker.isSignedIn()).toBe(false)
    await picker.signIn()
    expect(startLogin).toHaveBeenCalled()
    idToken = 'id'
    expect(picker.isSignedIn()).toBe(true)
  })

  it('refuses to pick before the sign-in', async () => {
    const picker = new TwakeDrivePicker(
      new WorkplaceStack(
        'https://{localpart}-drive.twake.app',
        {
          getIdToken: () => null,
          getEmail: () => null,
          getWorkplaceFqdn: () => null,
          startLoginInPopup: () => Promise.resolve(),
          startLoginSilently: () => Promise.reject(new Error('login_required'))
        },
        'alice'
      )
    )
    await expect(
      picker.pick(document.createElement('div'), {
        attachLabel: 'Attach',
        linkLabel: 'Send a link',
        theme: 'light',
        maxFileSize: 1,
        onReady: jest.fn(),
        onCloseButton: jest.fn()
      })
    ).rejects.toThrow('not_signed_in')
  })
})

describe('TwakeDrivePicker.pick', () => {
  it('exchanges the ID token once, creates the intent with the token of the stack and downloads the files', async () => {
    const calls: { url: string }[] = []
    const realFetch = global.fetch
    // Only what the SDK and the picker read of a response
    global.fetch = jest.fn((input: string | URL) => {
      const url = input.toString()
      calls.push({ url })
      if (url.endsWith('/auth/token_exchange'))
        return stackAnswer(TOKEN_EXCHANGE)
      if (url.endsWith('/intents'))
        return stackAnswer({
          data: {
            id: 'i',
            type: 'io.cozy.intents',
            attributes: { services: [{ slug: 'drive', href: 'https://d' }] }
          }
        })
      return Promise.resolve({
        ok: true,
        status: 200,
        blob: () => Promise.resolve(new Blob(['pdf']))
      })
    }) as never
    const picker = new TwakeDrivePicker(
      new WorkplaceStack('https://{workplaceFqdn}', sso, 'alice')
    )
    const intents = await import('cozy-interapp')
    let startOptions:
      | {
          onReadyToUse?: () => void
          onShowCross?: () => void
          onHideCross?: () => void
        }
      | undefined
    // The last intent stays open, until the picker is stopped
    const next: { isLeftOpen: boolean; entries: unknown[] } = {
      isLeftOpen: false,
      entries: [
        {
          name: 'a.pdf',
          mimeType: 'application/pdf',
          downloadLink: 'https://alice.twake.app/files/downloads/x'
        },
        // A shared drive, offered as its shortcut (#245): never downloaded
        {
          name: 'Team.url',
          mimeType: 'application/internet-shortcut',
          downloadLink: 'https://alice.twake.app/files/downloads/shortcut'
        }
      ]
    }
    const stop = jest.fn()
    const create = jest
      .spyOn(intents.default.prototype, 'create')

      .mockImplementation(() => {
        const started = Object.assign(
          next.isLeftOpen
            ? new Promise(() => undefined)
            : Promise.resolve(next.entries),
          { stop, sendData: () => undefined }
        )
        return Object.assign(Promise.resolve(INTENT), {
          start: (_element: HTMLElement, given?: typeof startOptions) => {
            startOptions = given
            return started
          }
        })
      })
    try {
      const options = {
        attachLabel: 'Attach',
        linkLabel: 'Send a link',
        theme: 'light' as const,
        maxFileSize: 1,
        onReady: jest.fn(),
        onCloseButton: jest.fn()
      }
      const picked = await picker.pick(document.createElement('div'), options)
      await picker.pick(document.createElement('div'), options)
      expect(
        picked?.kind === 'files'
          ? picked.files.map(f => [f.name, f.type])
          : picked
      ).toEqual([['a.pdf', 'application/pdf']])
      expect(picked?.kind === 'files' && picked.shortcuts).toBe(1)
      expect(calls.some(c => c.url.endsWith('/shortcut'))).toBe(false)
      expect(
        calls.filter(c => c.url.endsWith('/auth/token_exchange'))
      ).toHaveLength(1)
      expect(calls[0]?.url).toBe('https://alice.twake.app/auth/token_exchange')
      expect(create).toHaveBeenCalledWith(
        'PICK',
        'io.cozy.files',
        expect.objectContaining({
          sharingLink: { label: 'Send a link' },
          multiple: true
        }),
        ['GET']
      )
      // The messages of the picker reach the dialog
      startOptions?.onReadyToUse?.()
      startOptions?.onShowCross?.()
      startOptions?.onHideCross?.()
      expect(options.onReady).toHaveBeenCalledTimes(1)
      expect(options.onCloseButton.mock.calls).toEqual([[true], [false]])

      // Closed by the user: the intent stops, and its listener with it
      next.isLeftOpen = true
      void picker.pick(document.createElement('div'), options)
      await waitFor(() => {
        expect(create).toHaveBeenCalledTimes(3)
      })
      picker.stop()
      expect(stop).toHaveBeenCalledTimes(1)

      // Closed before the stack answered: no intent is made
      const early = picker.pick(document.createElement('div'), options)
      picker.stop()
      expect(await early).toBe(null)
      expect(create).toHaveBeenCalledTimes(3)

      // « Send a link » in Drive: its public links, nothing downloaded
      next.isLeftOpen = false
      next.entries = [
        { name: 'Plans', mimeType: null, sharingLink: 'https://s/public/x' }
      ]
      const downloads = calls.length
      expect(await picker.pick(document.createElement('div'), options)).toEqual(
        {
          kind: 'links',
          links: [{ name: 'Plans', url: 'https://s/public/x' }]
        }
      )
      expect(calls).toHaveLength(downloads)
    } finally {
      global.fetch = realFetch
      create.mockRestore()
    }
  })
})

describe('isShortcut', () => {
  it('tells a Cozy shortcut by its type, or by its .url name', () => {
    expect(
      isShortcut({ name: 'Team', mimeType: 'application/internet-shortcut' })
    ).toBe(true)
    expect(isShortcut({ name: 'Team.URL', mimeType: null })).toBe(true)
    expect(isShortcut({ name: 'a.pdf', mimeType: 'application/pdf' })).toBe(
      false
    )
    expect(isShortcut({ name: 'url', mimeType: 'text/plain' })).toBe(false)
  })
})
