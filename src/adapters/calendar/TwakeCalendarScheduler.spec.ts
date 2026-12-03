/** @jest-environment jsdom */
import { type IntentDocument } from 'cozy-interapp'

import { WorkplaceStack } from '@/adapters/drive/WorkplaceStack'
import { sso, stackAnswer, TOKEN_EXCHANGE } from '@/adapters/drive/testing'

import {
  READY_TIMEOUT_MS,
  TwakeCalendarScheduler
} from './TwakeCalendarScheduler'

/*
 * « Schedule a meeting » (D672): the form of Twake Calendar for a new event,
 * a cozy-stack intent (`CREATE io.cozy.calendar.events`, data
 * `{ attendees }`), that the stack of the workplace sends to Calendar, as the
 * composer of Twake Mail (D65). Calendar gives back the event created, or
 * null when the form was closed without saving (README of
 * twake-calendar-frontend, « Cozy-stack intents »).
 */

/** The event as Calendar gives it once saved. */
const EVENT = {
  uid: 'uid-1',
  title: 'Sprint review',
  start: '2026-11-12T09:00:00Z',
  end: '2026-11-12T10:00:00Z',
  allDay: false,
  timeZone: 'Europe/Paris',
  videoConferenceUrl: 'https://meet.twake.test/abc-defg-hij',
  url: 'https://calendar.twake.app/events/uid-1',
  // Every attendee, the organizer too (contract of 2026-11-20)
  attendees: [
    { email: 'alice@twake.app', name: 'Alice Martin' },
    { email: 'bob@twake.app', name: null }
  ]
}

/** What the stack answers to create(): the scheduler reads none of it */
const INTENT: IntentDocument = {
  id: 'intent-1',
  attributes: { action: 'CREATE', type: 'io.cozy.calendar.events' }
}

/**
 * What the card of the meeting shows, as Chat gives it to the port; Calendar
 * gets it as `expected` and checks it before it answers
 */
const CARD = { title: EVENT.title, start: EVENT.start }

const DRAFT = { attendees: ['bob@twake.app', 'eve@twake.app'] }
const quiet = { onReady: () => undefined, onHideCross: () => undefined }

const signedIn = (): TwakeCalendarScheduler =>
  new TwakeCalendarScheduler(
    new WorkplaceStack('https://{workplaceFqdn}', sso, 'alice')
  )

interface StartOptions {
  onReadyToUse?: () => void
  onHideCross?: () => void
}

/**
 * cozy-interapp, its intent created at once; `start` shows the service,
 * played by `service` with the options Chat gave.
 */
async function serviceIs(
  service: (options: StartOptions) => Promise<unknown>
): Promise<{ create: jest.SpyInstance; stop: jest.Mock }> {
  const intents = await import('cozy-interapp')
  const stop = jest.fn()
  const create = jest
    .spyOn(intents.default.prototype, 'create')
    .mockImplementation(() =>
      Object.assign(Promise.resolve(INTENT), {
        start: (_element: HTMLElement, options?: StartOptions) =>
          Object.assign(service(options ?? {}), {
            stop,
            sendData: () => undefined
          })
      })
    )
  return { create, stop }
}

/** A form of Calendar shown by cozy-interapp: its own stop, closed by the test. */
interface ShownForm {
  stop: jest.Mock
  close: (result: unknown) => void
}

/** cozy-interapp, each form it shows open until the test closes it. */
async function formsOfCalendar(): Promise<ShownForm[]> {
  const intents = await import('cozy-interapp')
  const forms: ShownForm[] = []
  jest.spyOn(intents.default.prototype, 'create').mockImplementation(() =>
    Object.assign(Promise.resolve(INTENT), {
      start: () => {
        let close: (result: unknown) => void = () => undefined
        const shown = new Promise(resolve => {
          close = resolve
        })
        const stop = jest.fn()
        forms.push({ stop, close })
        return Object.assign(shown, { stop, sendData: () => undefined })
      }
    })
  )
  return forms
}

/** Lets the steps of the stack and of cozy-interapp run. */
async function settle(): Promise<void> {
  for (let tries = 0; tries < 10; tries += 1) {
    await new Promise(resolve => {
      setTimeout(resolve, 0)
    })
  }
}

describe('TwakeCalendarScheduler', () => {
  const realFetch = global.fetch

  beforeEach(() => {
    // Only what the SDK reads of a response
    global.fetch = jest.fn(() => stackAnswer(TOKEN_EXCHANGE)) as never
  })

  afterEach(() => {
    global.fetch = realFetch
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  it('is signed in only with an ID token of the SSO', () => {
    expect(signedIn().isSignedIn()).toBe(true)
    expect(
      new TwakeCalendarScheduler(
        new WorkplaceStack(
          'https://{workplaceFqdn}',
          { ...sso, getIdToken: () => null },
          'alice'
        )
      ).isSignedIn()
    ).toBe(false)
  })

  // As the Drive picker (Clément, 2026-11-11, « Se connecter comme Drive »)
  it('signs in to the Twake SSO by the hidden frame while its session lives, no popup', async () => {
    const popup = jest.fn(() => Promise.resolve())
    const silently = jest.fn(() => Promise.resolve())
    const scheduler = new TwakeCalendarScheduler(
      new WorkplaceStack(
        'https://{workplaceFqdn}',
        { ...sso, startLoginInPopup: popup, startLoginSilently: silently },
        'alice'
      )
    )

    await scheduler.signIn()

    expect(silently).toHaveBeenCalledTimes(1)
    expect(popup).not.toHaveBeenCalled()
  })

  it('signs in by the popup when the hidden frame is refused, and is signed in after', async () => {
    let idToken: string | null = null
    const popup = jest.fn(() => {
      idToken = 'id'
      return Promise.resolve()
    })
    const scheduler = new TwakeCalendarScheduler(
      new WorkplaceStack(
        'https://{workplaceFqdn}',
        {
          ...sso,
          getIdToken: () => idToken,
          startLoginInPopup: popup,
          // No live SSO session: the sign-in goes on to the popup
          startLoginSilently: () => Promise.reject(new Error('login_required'))
        },
        'alice'
      )
    )
    expect(scheduler.isSignedIn()).toBe(false)

    await scheduler.signIn()

    expect(popup).toHaveBeenCalledTimes(1)
    expect(scheduler.isSignedIn()).toBe(true)
  })

  it('fails when the popup of the sign-in is blocked', async () => {
    const scheduler = new TwakeCalendarScheduler(
      new WorkplaceStack(
        'https://{workplaceFqdn}',
        {
          ...sso,
          getIdToken: () => null,
          startLoginInPopup: () => Promise.reject(new Error('popup_blocked')),
          startLoginSilently: () => Promise.reject(new Error('login_required'))
        },
        'alice'
      )
    )

    await expect(scheduler.signIn()).rejects.toThrow('popup_blocked')
  })

  it('refuses to open the form before the sign-in', async () => {
    const scheduler = new TwakeCalendarScheduler(
      new WorkplaceStack(
        'https://{workplaceFqdn}',
        { ...sso, getIdToken: () => null },
        'alice'
      )
    )

    await expect(
      scheduler.schedule(document.createElement('div'), DRAFT, quiet)
    ).rejects.toThrow('not_signed_in')
  })

  it('asks the stack for the form of Calendar with the attendees, and gives the event created', async () => {
    const calls: string[] = []
    global.fetch = jest.fn((input: string | URL) => {
      calls.push(input.toString())
      return stackAnswer(TOKEN_EXCHANGE)
    }) as never
    let given: StartOptions = {}
    const { create } = await serviceIs(options => {
      given = options
      return Promise.resolve(EVENT)
    })
    const onHideCross = jest.fn()

    await expect(
      signedIn().schedule(document.createElement('div'), DRAFT, {
        onReady: () => undefined,
        onHideCross
      })
    ).resolves.toEqual(EVENT)

    expect(calls[0]).toBe('https://alice.twake.app/auth/token_exchange')
    expect(create).toHaveBeenCalledWith('CREATE', 'io.cozy.calendar.events', {
      attendees: ['bob@twake.app', 'eve@twake.app']
    })
    // Calendar hides the close button of Chat: it draws its own
    given.onHideCross?.()
    expect(onHideCross).toHaveBeenCalled()
  })

  it('asks for the form with no attendee when nobody could be read', async () => {
    const { create } = await serviceIs(() => Promise.resolve(null))

    await signedIn().schedule(
      document.createElement('div'),
      { attendees: [] },
      quiet
    )

    expect(create).toHaveBeenCalledWith('CREATE', 'io.cozy.calendar.events', {
      attendees: []
    })
  })

  it('says when the form of Calendar is shown', async () => {
    const onReady = jest.fn()
    await serviceIs(options => {
      options.onReadyToUse?.()
      return Promise.resolve(null)
    })

    await signedIn().schedule(document.createElement('div'), DRAFT, {
      onReady,
      onHideCross: () => undefined
    })

    expect(onReady).toHaveBeenCalled()
  })

  it('gives no meeting when the form was closed without saving', async () => {
    await serviceIs(() => Promise.resolve(null))

    await expect(
      signedIn().schedule(document.createElement('div'), DRAFT, quiet)
    ).resolves.toBeNull()
  })

  it.each([
    ['the answer of another intent', { status: 'sent' }],
    ['an event without a title', { ...EVENT, title: undefined }],
    ['an event whose dates are not dates', { ...EVENT, start: 'soon' }],
    ['a string', 'uid-1']
  ])('gives no meeting for %s', async (_case, result) => {
    await serviceIs(() => Promise.resolve(result))

    await expect(
      signedIn().schedule(document.createElement('div'), DRAFT, quiet)
    ).resolves.toBeNull()
  })

  // Calendar throws to its client when it cannot serve the intent: session
  // ended, token or intent refused by the stack, data of another shape
  it('fails, and removes the frame, when Calendar cannot show its form', async () => {
    const { stop } = await serviceIs(() =>
      Promise.reject(new Error('session ended'))
    )

    await expect(
      signedIn().schedule(document.createElement('div'), DRAFT, quiet)
    ).rejects.toThrow()
    expect(stop).toHaveBeenCalled()
  })

  it('keeps waiting for Calendar once its form shows, however long it takes', async () => {
    jest.useFakeTimers()
    let save: (result: unknown) => void = () => undefined
    await serviceIs(options => {
      options.onReadyToUse?.()
      return new Promise(resolve => {
        save = resolve
      })
    })

    const scheduling = signedIn().schedule(
      document.createElement('div'),
      DRAFT,
      quiet
    )
    await jest.advanceTimersByTimeAsync(READY_TIMEOUT_MS * 2)
    save(EVENT)

    await expect(scheduling).resolves.toEqual(EVENT)
  })

  it('leaves the form of Calendar in place while it is filled in', async () => {
    const forms = await formsOfCalendar()

    const scheduling = signedIn().schedule(
      document.createElement('div'),
      DRAFT,
      quiet
    )
    await settle()

    expect(forms).toHaveLength(1)
    expect(forms[0]?.stop).not.toHaveBeenCalled()
    forms[0]?.close(EVENT)
    await expect(scheduling).resolves.toEqual(EVENT)
  })

  // The dialog closed, then opened again at once
  it('closes the form opened again when the dialog closes again', async () => {
    const forms = await formsOfCalendar()
    const scheduler = signedIn()

    const first = scheduler.schedule(
      document.createElement('div'),
      DRAFT,
      quiet
    )
    await settle()
    scheduler.stop()
    const second = scheduler.schedule(
      document.createElement('div'),
      DRAFT,
      quiet
    )
    await expect(first).resolves.toBeNull()
    await settle()
    scheduler.stop()

    expect(forms).toHaveLength(2)
    expect(forms[1]?.stop).toHaveBeenCalled()
    await expect(second).resolves.toBeNull()
  })

  describe('when Calendar does not show', () => {
    let release: () => void = () => undefined

    beforeEach(() => {
      // The token exchange answers when the test lets it
      global.fetch = jest.fn(
        () =>
          new Promise(resolve => {
            release = () => {
              resolve(stackAnswer(TOKEN_EXCHANGE))
            }
          })
      ) as never
    })

    it('gives up after 30 s and removes the frame', async () => {
      jest.useFakeTimers()
      // Calendar never says it is ready nor answers
      const { stop } = await serviceIs(
        () => new Promise<never>(() => undefined)
      )

      const scheduling = signedIn().schedule(
        document.createElement('div'),
        DRAFT,
        quiet
      )
      // Caught at once: the rejection comes while the timers run
      const failure = scheduling.then(
        () => null,
        (error: unknown) => error
      )
      release()
      await jest.advanceTimersByTimeAsync(READY_TIMEOUT_MS)

      expect(READY_TIMEOUT_MS).toBe(30_000)
      expect(await failure).toBeInstanceOf(Error)
      expect(stop).toHaveBeenCalled()
    })

    it('waits the 30 s before giving up', async () => {
      jest.useFakeTimers()
      await serviceIs(() => new Promise<never>(() => undefined))

      const outcome = signedIn()
        .schedule(document.createElement('div'), DRAFT, quiet)
        .then(
          () => 'settled',
          () => 'settled'
        )
      release()
      await jest.advanceTimersByTimeAsync(READY_TIMEOUT_MS - 1_000)

      await expect(
        Promise.race([outcome, Promise.resolve('waiting')])
      ).resolves.toBe('waiting')
    })

    it('shows only the second form when asked twice during the sign-in', async () => {
      const { create } = await serviceIs(() => Promise.resolve(EVENT))
      const scheduler = signedIn()

      const first = scheduler.schedule(
        document.createElement('div'),
        DRAFT,
        quiet
      )
      const second = scheduler.schedule(
        document.createElement('div'),
        DRAFT,
        quiet
      )
      release()

      await expect(first).resolves.toBeNull()
      await expect(second).resolves.toEqual(EVENT)
      expect(create).toHaveBeenCalledTimes(1)
    })

    it('shows no frame when stopped during the sign-in to the stack', async () => {
      const intents = await import('cozy-interapp')
      const create = jest.spyOn(intents.default.prototype, 'create')
      const scheduler = signedIn()

      const scheduling = scheduler.schedule(
        document.createElement('div'),
        DRAFT,
        quiet
      )
      scheduler.stop()
      release()

      await expect(scheduling).resolves.toBeNull()
      expect(create).not.toHaveBeenCalled()
    })
  })

  describe('with cozy-interapp, when the stack answers late', () => {
    let answerIntent: (() => void) | null = null

    beforeEach(() => {
      answerIntent = null
      global.fetch = jest.fn((input: string | URL) => {
        if (input.toString().endsWith('/auth/token_exchange')) {
          return stackAnswer(TOKEN_EXCHANGE)
        }
        // POST /intents: answered when the test lets it
        return new Promise(resolve => {
          answerIntent = () => {
            resolve(
              stackAnswer({
                data: {
                  id: 'i',
                  type: 'io.cozy.intents',
                  attributes: {
                    client: 'https://chat.twake.app',
                    services: [
                      {
                        slug: 'calendar',
                        href: 'https://calendar.twake.app/intents?intent=i'
                      }
                    ]
                  }
                }
              })
            )
          }
        })
      }) as never
    })

    async function untilTheIntentIsAsked(): Promise<void> {
      for (let tries = 0; answerIntent === null && tries < 50; tries += 1) {
        await Promise.resolve()
        await new Promise(resolve => {
          setTimeout(resolve, 0)
        })
      }
      expect(answerIntent).not.toBe(null)
    }

    function messageListeners(): () => number {
      const added = jest.spyOn(window, 'addEventListener')
      const removed = jest.spyOn(window, 'removeEventListener')
      return () =>
        added.mock.calls.filter(([type]) => type === 'message').length -
        removed.mock.calls.filter(([type]) => type === 'message').length
    }

    it('leaves no frame nor listener when stopped before the stack answers', async () => {
      const listeners = messageListeners()
      const container = document.createElement('div')
      const scheduler = signedIn()

      const scheduling = scheduler.schedule(container, DRAFT, quiet)
      await untilTheIntentIsAsked()
      scheduler.stop()
      await expect(scheduling).resolves.toBeNull()
      answerIntent?.()
      await settle()

      expect(container.querySelector('iframe')).toBe(null)
      expect(listeners()).toBe(0)
    })

    it('leaves no frame when the 30 s are over before the stack answers', async () => {
      jest.useFakeTimers()
      const container = document.createElement('div')

      const scheduling = signedIn().schedule(container, DRAFT, quiet)
      const failure = scheduling.then(
        () => null,
        (error: unknown) => error
      )
      for (let tries = 0; answerIntent === null && tries < 50; tries += 1) {
        await jest.advanceTimersByTimeAsync(1)
      }
      await jest.advanceTimersByTimeAsync(READY_TIMEOUT_MS)
      expect(await failure).toBeInstanceOf(Error)
      answerIntent?.()
      await jest.advanceTimersByTimeAsync(10)

      expect(container.querySelector('iframe')).toBe(null)
    })
  })

  /*
   * The answer of an invited reader (meeting card v2, 2026-11-20): « Yes » or
   * « No » opens the event in Calendar, a second cozy-stack intent (`OPEN
   * io.cozy.calendar.events`, data `{ uid, partstat }`), which sends that
   * answer first and shows the event with every reply; it gives back the
   * answer of the user when it closes, `{ partstat }`, or null.
   */
  it('asks the stack for the event in Calendar with the answer, and gives the answer back', async () => {
    const { create } = await serviceIs(() =>
      Promise.resolve({ partstat: 'ACCEPTED' })
    )

    await expect(
      signedIn().openEvent(
        document.createElement('div'),
        { uid: 'uid-1', partstat: 'ACCEPTED', ...CARD },
        quiet
      )
    ).resolves.toBe('ACCEPTED')

    // What the card shows goes along: Calendar sends the answer at once only
    // when the event it finds is that one (« Vérifier puis envoyer », 2026-11-21)
    expect(create).toHaveBeenCalledWith('OPEN', 'io.cozy.calendar.events', {
      uid: 'uid-1',
      partstat: 'ACCEPTED',
      expected: { title: 'Sprint review', start: '2026-11-12T09:00:00Z' }
    })
  })

  it('gives back the answer changed in Calendar before it closed', async () => {
    await serviceIs(() => Promise.resolve({ partstat: 'TENTATIVE' }))

    await expect(
      signedIn().openEvent(
        document.createElement('div'),
        { uid: 'uid-1', partstat: 'DECLINED', ...CARD },
        quiet
      )
    ).resolves.toBe('TENTATIVE')
  })

  it.each([
    ['nothing (closed without an answer)', null],
    ['an answer Calendar does not give', { partstat: 'MAYBE' }],
    ['an answer that is no record', 'ACCEPTED'],
    ['a record without an answer', { status: 'sent' }]
  ])('gives no answer for %s', async (_case, result) => {
    await serviceIs(() => Promise.resolve(result))

    await expect(
      signedIn().openEvent(
        document.createElement('div'),
        { uid: 'uid-1', partstat: 'ACCEPTED', ...CARD },
        quiet
      )
    ).resolves.toBeNull()
  })

  it('says when the event in Calendar is shown', async () => {
    const onReady = jest.fn()
    await serviceIs(options => {
      options.onReadyToUse?.()
      return Promise.resolve(null)
    })

    await signedIn().openEvent(
      document.createElement('div'),
      { uid: 'uid-1', partstat: 'ACCEPTED', ...CARD },
      { onReady, onHideCross: () => undefined }
    )

    expect(onReady).toHaveBeenCalled()
  })

  it('refuses to open the event before the sign-in', async () => {
    const scheduler = new TwakeCalendarScheduler(
      new WorkplaceStack(
        'https://{workplaceFqdn}',
        { ...sso, getIdToken: () => null },
        'alice'
      )
    )

    await expect(
      scheduler.openEvent(
        document.createElement('div'),
        { uid: 'uid-1', partstat: 'ACCEPTED', ...CARD },
        quiet
      )
    ).rejects.toThrow('not_signed_in')
  })

  // A stack or a Calendar without the OPEN intent refuses it
  it('fails, and removes the frame, when Calendar cannot show the event', async () => {
    const { stop } = await serviceIs(() =>
      Promise.reject(new Error('no service for OPEN'))
    )

    await expect(
      signedIn().openEvent(
        document.createElement('div'),
        { uid: 'uid-1', partstat: 'DECLINED', ...CARD },
        quiet
      )
    ).rejects.toThrow()
    expect(stop).toHaveBeenCalled()
  })

  it('removes the event shown when stopped, with no answer', async () => {
    const forms = await formsOfCalendar()
    const scheduler = signedIn()

    const opening = scheduler.openEvent(
      document.createElement('div'),
      { uid: 'uid-1', partstat: 'ACCEPTED', ...CARD },
      quiet
    )
    await settle()
    scheduler.stop()

    await expect(opening).resolves.toBeNull()
    expect(forms[0]?.stop).toHaveBeenCalled()
  })

  /*
   * « Pick from my calendar » (Clément, 2026-12-03): the intent
   * `PICK io.cozy.calendar.events` with no data shows Calendar's own list of
   * events; it gives back the event chosen, as CREATE does, with its
   * `recurrence` (null for a one-off), or null when closed without choosing.
   */
  describe('picking an event of Calendar', () => {
    const SERIES = {
      rrule: 'FREQ=WEEKLY;BYDAY=MO',
      exdates: ['2026-11-23T10:00:00'],
      overrides: [
        {
          recurrenceId: '2026-11-30T10:00:00',
          start: '2026-12-01T10:00:00',
          end: '2026-12-01T11:00:00',
          cancelled: false
        }
      ]
    }

    it('asks the stack for the PICK of events with no data, and gives the event chosen', async () => {
      const { create } = await serviceIs(() =>
        Promise.resolve({ ...EVENT, recurrence: null })
      )

      const picked = await signedIn().pickEvent(
        document.createElement('div'),
        quiet
      )

      expect(create).toHaveBeenCalledWith('PICK', 'io.cozy.calendar.events', {})
      expect(picked).toMatchObject({
        uid: EVENT.uid,
        title: EVENT.title,
        start: EVENT.start,
        attendees: EVENT.attendees
      })
      expect(picked?.recurrence ?? null).toBeNull()
    })

    it('gives the recurrence of a series, read as untrusted', async () => {
      await serviceIs(() => Promise.resolve({ ...EVENT, recurrence: SERIES }))

      const picked = await signedIn().pickEvent(
        document.createElement('div'),
        quiet
      )

      expect(picked?.recurrence).toEqual(SERIES)
    })

    it('drops a recurrence of another shape, and gives the event as a one-off', async () => {
      await serviceIs(() =>
        Promise.resolve({ ...EVENT, recurrence: { rrule: 42 } })
      )

      const picked = await signedIn().pickEvent(
        document.createElement('div'),
        quiet
      )

      expect(picked).toMatchObject({ uid: EVENT.uid })
      expect(picked?.recurrence ?? null).toBeNull()
    })

    it('says when Calendar shows its list, and when it draws its own close button', async () => {
      const onReady = jest.fn()
      const onHideCross = jest.fn()
      await serviceIs(options => {
        options.onReadyToUse?.()
        options.onHideCross?.()
        return Promise.resolve(null)
      })

      await signedIn().pickEvent(document.createElement('div'), {
        onReady,
        onHideCross
      })

      expect(onReady).toHaveBeenCalled()
      expect(onHideCross).toHaveBeenCalled()
    })

    it('gives no event when closed without choosing', async () => {
      await serviceIs(() => Promise.resolve(null))

      await expect(
        signedIn().pickEvent(document.createElement('div'), quiet)
      ).resolves.toBeNull()
    })

    it.each([
      ['the answer of another intent', { status: 'sent' }],
      ['an event without a title', { ...EVENT, title: undefined }],
      ['an event whose dates are not dates', { ...EVENT, start: 'soon' }],
      ['a string', 'uid-1']
    ])('gives no event for %s', async (_case, result) => {
      await serviceIs(() => Promise.resolve(result))

      await expect(
        signedIn().pickEvent(document.createElement('div'), quiet)
      ).resolves.toBeNull()
    })

    it('refuses to show the list before the sign-in', async () => {
      const scheduler = new TwakeCalendarScheduler(
        new WorkplaceStack(
          'https://{workplaceFqdn}',
          { ...sso, getIdToken: () => null },
          'alice'
        )
      )

      await expect(
        scheduler.pickEvent(document.createElement('div'), quiet)
      ).rejects.toThrow('not_signed_in')
    })

    // The stack has no service for PICK today (manifest: CREATE, OPEN)
    it('fails, and removes the frame, when the stack has no PICK', async () => {
      const { stop } = await serviceIs(() =>
        Promise.reject(new Error('no service for PICK'))
      )

      await expect(
        signedIn().pickEvent(document.createElement('div'), quiet)
      ).rejects.toThrow()
      expect(stop).toHaveBeenCalled()
    })

    it('fails after 30 s when Calendar does not show, and removes the frame', async () => {
      jest.useFakeTimers()
      const { stop } = await serviceIs(
        () => new Promise<never>(() => undefined)
      )

      const picking = signedIn()
        .pickEvent(document.createElement('div'), quiet)
        .then(
          () => null,
          (error: unknown) => error
        )
      await jest.advanceTimersByTimeAsync(READY_TIMEOUT_MS)

      expect(await picking).toBeInstanceOf(Error)
      expect(stop).toHaveBeenCalled()
    })

    it('keeps waiting for the choice once the list shows, however long it takes', async () => {
      jest.useFakeTimers()
      let choose: (result: unknown) => void = () => undefined
      await serviceIs(options => {
        options.onReadyToUse?.()
        return new Promise(resolve => {
          choose = resolve
        })
      })

      const picking = signedIn().pickEvent(document.createElement('div'), quiet)
      await jest.advanceTimersByTimeAsync(READY_TIMEOUT_MS * 10)
      choose(EVENT)

      await expect(picking).resolves.toMatchObject({ uid: EVENT.uid })
    })

    it('removes the list shown when stopped, with no event', async () => {
      const forms = await formsOfCalendar()
      const scheduler = signedIn()

      const picking = scheduler.pickEvent(document.createElement('div'), quiet)
      await settle()
      scheduler.stop()

      await expect(picking).resolves.toBeNull()
      expect(forms[0]?.stop).toHaveBeenCalled()
    })
  })
})
