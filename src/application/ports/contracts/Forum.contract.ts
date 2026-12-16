// One suite of behaviours for `Forum`, run against the in-memory fake
// (`npm test`) and against the Matrix adapter on Synapse (`npm run
// test:integration`). A bug from a gap between the two adds a case here.
//
// A forum room holds feedback: each post is a bug or an idea that members
// vote for with a 👍 and that moderators give a status. A post with no
// reply is a post as much as one with replies.
import { type Forum } from '@/application/ports/Forum'
import { type ForumPost } from '@/domain/forum'

export interface ForumSubject {
  port: Forum
  /** The user under test. */
  userId: string
  /** The same room seen by a plain member, who is no moderator. */
  memberPort: Forum
  /** Two forum rooms the user is in, and may moderate. */
  roomId: string
  otherRoomId: string
  /** Another member of the room votes for the post, from their own device. */
  otherVotes: (roomId: string, postId: string) => Promise<void>
  /** Polls `read` until it gives a value: the adapter learns by sync. */
  settle: <T>(read: () => Promise<T | null | false | undefined>) => Promise<T>
}

export function describeForumContract(make: () => Promise<ForumSubject>): void {
  let subject: ForumSubject
  let port: Forum

  beforeEach(async () => {
    subject = await make()
    port = subject.port
  })

  const bug = {
    title: 'Notifications en double',
    kind: 'bug' as const,
    text: 'Chaque message sonne deux fois.'
  }

  async function newPost(
    roomId = subject.roomId,
    post: typeof bug = bug
  ): Promise<string> {
    const result = await port.savePost(roomId, post)
    if (!result.ok) throw new Error(result.error)
    return result.postId
  }

  /** The post as the list shows it once `isReady` says so. */
  const postWhen = (
    postId: string,
    isReady: (post: ForumPost) => boolean = () => true,
    roomId = subject.roomId
  ): Promise<ForumPost> =>
    subject.settle(async () => {
      const found = (await port.fetchPosts(roomId)).find(p => p.id === postId)
      return found && isReady(found) ? found : null
    })

  it('lists a new post with its title, kind and text, written by the user, with no vote, no reply and no status', async () => {
    const postId = await newPost()

    expect(await postWhen(postId)).toMatchObject({
      id: postId,
      title: 'Notifications en double',
      kind: 'bug',
      body: 'Chaque message sonne deux fois.',
      authorId: subject.userId,
      votes: 0,
      voted: false,
      replyCount: 0,
      status: null
    })
  })

  it('lists the posts of the room asked for, not those of another forum room', async () => {
    const mine = await newPost(subject.roomId)
    const other = await newPost(subject.otherRoomId, {
      ...bug,
      title: 'Ailleurs'
    })
    await postWhen(mine)
    await postWhen(other, () => true, subject.otherRoomId)

    const ids = (await port.fetchPosts(subject.roomId)).map(p => p.id)

    expect(ids).toContain(mine)
    expect(ids).not.toContain(other)
  })

  it('counts a vote and knows the user voted', async () => {
    const postId = await newPost()

    expect(await port.saveVote(subject.roomId, postId, true)).toEqual({
      ok: true
    })

    expect(await postWhen(postId, p => p.voted)).toMatchObject({
      votes: 1,
      voted: true
    })
  })

  it('counts one vote when the user votes twice', async () => {
    const postId = await newPost()

    await port.saveVote(subject.roomId, postId, true)
    expect(await port.saveVote(subject.roomId, postId, true)).toEqual({
      ok: true
    })

    expect(await postWhen(postId, p => p.voted)).toMatchObject({ votes: 1 })
  })

  it('takes the vote back', async () => {
    const postId = await newPost()
    await port.saveVote(subject.roomId, postId, true)
    await postWhen(postId, p => p.voted)

    expect(await port.saveVote(subject.roomId, postId, false)).toEqual({
      ok: true
    })

    expect(await postWhen(postId, p => !p.voted)).toMatchObject({
      votes: 0,
      voted: false
    })
  })

  it('takes back a vote the user never gave without harm', async () => {
    const postId = await newPost()

    expect(await port.saveVote(subject.roomId, postId, false)).toEqual({
      ok: true
    })

    expect(await postWhen(postId)).toMatchObject({ votes: 0, voted: false })
  })

  it('counts the vote of another member, and keeps it when the user takes theirs back', async () => {
    const postId = await newPost()
    await subject.otherVotes(subject.roomId, postId)
    await port.saveVote(subject.roomId, postId, true)
    await postWhen(postId, p => p.votes === 2)

    await port.saveVote(subject.roomId, postId, false)

    expect(await postWhen(postId, p => !p.voted)).toMatchObject({
      votes: 1,
      voted: false
    })
  })

  it('gives a post the status set, and the last one when it changes', async () => {
    const postId = await newPost()

    expect(await port.saveStatus(subject.roomId, postId, 'confirmed')).toEqual({
      ok: true
    })
    expect(await postWhen(postId, p => p.status === 'confirmed')).toBeDefined()
    await port.saveStatus(subject.roomId, postId, 'done')

    expect(await postWhen(postId, p => p.status === 'done')).toMatchObject({
      status: 'done'
    })
  })

  it('keeps the status of a post to that post', async () => {
    const first = await newPost()
    const second = await newPost(subject.roomId, { ...bug, title: 'Autre' })

    await port.saveStatus(subject.roomId, first, 'planned')

    await postWhen(first, p => p.status === 'planned')
    expect(await postWhen(second)).toMatchObject({ status: null })
  })

  it('refuses a room it does not know, and sends nothing', async () => {
    const unknown = '!unknown:test'

    expect(await port.savePost(unknown, bug)).toEqual({
      ok: false,
      error: 'room_not_found'
    })
    expect(await port.saveVote(unknown, '$post', true)).toEqual({
      ok: false,
      error: 'room_not_found'
    })
    expect(await port.saveStatus(unknown, '$post', 'done')).toEqual({
      ok: false,
      error: 'room_not_found'
    })
    expect(await port.fetchPosts(unknown)).toEqual([])
  })

  it('says a moderator may set the status and a plain member may not', async () => {
    expect(await port.fetchCanSetStatus(subject.roomId)).toBe(true)
    expect(await subject.memberPort.fetchCanSetStatus(subject.roomId)).toBe(
      false
    )
  })

  it('counts the change of a status as a reply of the post, and as its latest activity', async () => {
    const postId = await newPost()
    const before = await postWhen(postId)

    await port.saveStatus(subject.roomId, postId, 'planned')

    const after = await postWhen(postId, p => p.replyCount === 1)
    expect(after.lastActivityAt).toBeGreaterThanOrEqual(before.lastActivityAt)
    expect(after.replyCount).toBe(before.replyCount + 1)
  })
}
