import { NOTES_ROOM_ACCOUNT_DATA, NOTES_ROOM_TYPE } from './room'

// Other clients and devices find the notes room by these two names
describe('the names of the notes room', () => {
  it('are under app.twake.chat, as the other rooms typed by the app', () => {
    expect(NOTES_ROOM_TYPE).toBe('app.twake.chat.notes')
    expect(NOTES_ROOM_ACCOUNT_DATA).toBe('app.twake.chat.notes_room')
  })
})
