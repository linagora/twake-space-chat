import {
  makeDelayedRepository,
  ROOM_ID,
  startDelayedHomeserver,
  type DelayedHomeserver
} from '@/test/delayedHomeserver'

// D946: what the owner writes as a supervised bot account carries
// `app.twake.bot.sent_by_owner: true`, a scheduled message too.
const MARK = 'app.twake.bot.sent_by_owner'
const HOUR = 3_600_000

describe('a scheduled message of a supervised bot account', () => {
  let homeserver: DelayedHomeserver
  afterEach(async () => {
    await homeserver.close()
  })

  it('carries app.twake.bot.sent_by_owner: true', async () => {
    homeserver = await startDelayedHomeserver()
    const repository = makeDelayedRepository(homeserver, { isSupervised: true })

    await repository.scheduledMessages.saveScheduledMessage(
      ROOM_ID,
      'later',
      Date.now() + HOUR
    )

    const [sent] = homeserver.sends()
    expect(sent?.body).toMatchObject({ body: 'later', [MARK]: true })
  })

  it('is not marked on the account of a person', async () => {
    homeserver = await startDelayedHomeserver()
    const repository = makeDelayedRepository(homeserver)

    await repository.scheduledMessages.saveScheduledMessage(
      ROOM_ID,
      'later',
      Date.now() + HOUR
    )

    const [sent] = homeserver.sends()
    expect(sent?.body).not.toHaveProperty(MARK)
  })
})
