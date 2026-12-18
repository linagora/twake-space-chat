import { type Forum } from '@/application/ports/Forum'
import { type ForumPost, type NewForumPost } from '@/domain/forum'

export interface ForumSubject {
  port: Forum
  userId: string
  memberPort: Forum
  roomId: string
  otherRoomId: string
  otherVotes: (roomId: string, postId: string) => Promise<void>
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
    post: NewForumPost = bug
  ): Promise<string> {
    const result = await port.savePost(roomId, post)
    if (!result.ok) throw new Error(result.error)
    return result.postId
  }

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

  it('lists a post saved with an image with that image, and the same title and text as a post without one', async () => {
    const result = await port.savePost(subject.roomId, {
      ...bug,
      image: {
        name: 'crash.png',
        mimeType: 'image/png',
        data: new Uint8Array([137, 80, 78, 71])
      }
    })
    if (!result.ok) throw new Error(result.error)

    const post = await postWhen(result.postId)

    expect(post).toMatchObject({
      title: 'Notifications en double',
      kind: 'bug',
      body: 'Chaque message sonne deux fois.'
    })
    expect(post.image).toMatchObject({
      kind: 'image',
      name: 'crash.png',
      mimeType: 'image/png'
    })
  })

  it('lists a post saved without an image with no image', async () => {
    const postId = await newPost()

    expect((await postWhen(postId)).image).toBeNull()
  })

  it('lists a post saved with tags with those tags, in the order given', async () => {
    const postId = await newPost(subject.roomId, {
      ...bug,
      tags: ['Android', 'perf']
    })

    expect((await postWhen(postId)).tags).toEqual(['Android', 'perf'])
  })

  it('lists a post saved without tags with an empty list of tags', async () => {
    const postId = await newPost()

    expect((await postWhen(postId)).tags).toEqual([])
  })
}
