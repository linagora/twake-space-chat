import '../../public/push-display.js'

interface Display {
  title: string
  body: string
}
interface WindowClient {
  url: string
  focused: boolean
  visibilityState: 'visible' | 'hidden'
}
const { pushDisplay, isToldByWindow, windowToOpen } =
  globalThis as typeof globalThis & {
    pushDisplay: (n: Record<string, unknown>, now?: number) => Display | null
    isToldByWindow: (windows: WindowClient[]) => boolean
    windowToOpen: (windows: WindowClient[]) => WindowClient | null
  }

const APP = 'https://chat.test'
const tab = (
  path: string,
  visibilityState: 'visible' | 'hidden',
  focused = false
): WindowClient => ({ url: `${APP}${path}`, focused, visibilityState })

describe('pushDisplay', () => {
  it('tells a request to bring an assistant in', () => {
    expect(
      pushDisplay({
        sender_display_name: 'Bob',
        type: 'app.twake.chat.assistant_request',
        assistant_body: 'demande son assistant',
        body: 'Nouveau message'
      })
    ).toEqual({ title: 'Bob', body: 'demande son assistant' })
  })

  it('names the sender and the room, with the generic body', () => {
    expect(
      pushDisplay({
        sender_display_name: 'Alice',
        room_name: 'Projet X',
        in_room: 'dans',
        body: 'Nouveau message',
        type: 'm.room.message'
      })
    ).toEqual({ title: 'Alice dans Projet X', body: 'Nouveau message' })
  })

  it('names the sender alone in a direct room', () => {
    expect(
      pushDisplay({ sender_display_name: 'Alice', sender: '@alice:x' })?.title
    ).toBe('Alice')
  })

  it('shows the text of a message in the clear when the user shows it', () => {
    const push = {
      sender_display_name: 'Alice',
      type: 'm.room.message',
      body: 'Nouveau message',
      content: { msgtype: 'm.text', body: 'On livre vendredi' }
    }

    expect(pushDisplay({ ...push, show_text: true })?.body).toBe(
      'On livre vendredi'
    )
    // Hidden on a shared screen, and by a pusher that predates the choice
    expect(pushDisplay({ ...push, show_text: false })?.body).toBe(
      'Nouveau message'
    )
    expect(pushDisplay(push)?.body).toBe('Nouveau message')
  })

  it('tells an encrypted message, never its ciphertext', () => {
    expect(
      pushDisplay({
        sender_display_name: 'Alice',
        type: 'm.room.encrypted',
        body: 'Nouveau message',
        encrypted_body: 'Vous avez un message chiffré',
        show_text: true,
        content: { algorithm: 'm.megolm.v1.aes-sha2', ciphertext: 'AwgA' }
      })?.body
    ).toBe('Vous avez un message chiffré')
  })

  it('falls back to the title of the pusher without a sender', () => {
    expect(pushDisplay({ title: 'Twake Chat' })?.title).toBe('Twake Chat')
  })

  describe('the ring of a call', () => {
    const ring = (
      content: Record<string, unknown>
    ): Record<string, unknown> => ({
      sender_display_name: 'Alice',
      type: 'org.matrix.msc4075.rtc.notification',
      call_body: 'vous appelle',
      content: { notification_type: 'ring', ...content }
    })

    it('tells who calls while the ring lasts', () => {
      expect(
        pushDisplay(ring({ sender_ts: 1000, lifetime: 30_000 }), 2000)
      ).toEqual({
        title: 'Alice',
        body: 'vous appelle',
        until: 31_000,
        answer: 'Answer',
        decline: 'Decline'
      })
    })

    it('tells nothing for a deployment without calls (D855)', () => {
      expect(
        pushDisplay(
          {
            ...ring({ sender_ts: 1000, lifetime: 30_000 }),
            rings_calls: false
          },
          2000
        )
      ).toBeNull()
    })

    it('tells nothing once the ring is over', () => {
      expect(
        pushDisplay(ring({ sender_ts: 1000, lifetime: 30_000 }), 31_000)
      ).toBeNull()
      // A lifetime beyond 2 min is cut
      expect(
        pushDisplay(ring({ sender_ts: 5_000_000, lifetime: 30_000 }), 2000)
      ).toMatchObject({ until: 32_000 })
      expect(
        pushDisplay(ring({ sender_ts: 0, lifetime: 600_000 }), 119_000)
      ).not.toBeNull()
      expect(
        pushDisplay(ring({ sender_ts: 0, lifetime: 600_000 }), 121_000)
      ).toBeNull()
    })

    it('tells a call started without ringing as a message, with no buttons', () => {
      const quiet = pushDisplay(
        { ...ring({ notification_type: 'notification', sender_ts: 0 }) },
        1
      )
      expect(quiet).toEqual({ title: 'Alice', body: 'started a call' })
      expect(quiet).not.toHaveProperty('answer')
      expect(quiet).not.toHaveProperty('until')
    })
  })
})

describe('isToldByWindow', () => {
  it('leaves the push to the worker with every tab closed', () => {
    expect(isToldByWindow([])).toBe(false)
  })

  it('leaves it to a visible tab, which notifies by itself', () => {
    expect(isToldByWindow([tab('/rooms/x', 'visible')])).toBe(true)
  })

  it('shows it for a hidden tab, which the browser may have frozen', () => {
    expect(isToldByWindow([tab('/', 'hidden')])).toBe(false)
  })

  it('leaves it to a visible Twake Space, whose frame asks Space to show it (D114)', () => {
    expect(isToldByWindow([tab('/embed/rooms/%21space%3Ax', 'visible')])).toBe(
      true
    )
    expect(isToldByWindow([tab('/embed/rooms/%21space%3Ax', 'hidden')])).toBe(
      false
    )
  })
})

describe('windowToOpen', () => {
  it('opens the room in the focused tab, else a visible one, never a frame', () => {
    const frame = tab('/embed/rooms/%21s', 'visible', true)
    const hidden = tab('/', 'hidden')
    const visible = tab('/rooms/x', 'visible')

    expect(windowToOpen([frame, hidden, visible])).toBe(visible)
    expect(windowToOpen([frame, hidden])).toBe(hidden)
    expect(windowToOpen([frame])).toBeNull()
  })
})
