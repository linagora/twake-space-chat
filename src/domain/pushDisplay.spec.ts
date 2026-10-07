import '../../public/push-display.js'

interface Display {
  title: string
  body: string | undefined
}
const { pushDisplay } = globalThis as typeof globalThis & {
  pushDisplay: (n: Record<string, string>) => Display
}

describe('pushDisplay', () => {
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
      pushDisplay({ sender_display_name: 'Alice', sender: '@alice:x' }).title
    ).toBe('Alice')
  })

  it('shows no body for an encrypted event, never any text', () => {
    expect(
      pushDisplay({
        sender_display_name: 'Alice',
        type: 'm.room.encrypted',
        body: 'Nouveau message'
      }).body
    ).toBeUndefined()
  })

  it('falls back to the title of the pusher without a sender', () => {
    expect(pushDisplay({ title: 'Twake Chat' }).title).toBe('Twake Chat')
  })
})
