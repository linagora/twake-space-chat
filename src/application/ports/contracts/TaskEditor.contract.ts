// One suite of behaviours for `TaskEditor`, run against the in-memory fake
// (`npm test`) and against the adapter of Twake Tasks with its server played
// (`TwakeTaskEditor.spec.ts`), so that the two keep saying the same (D446).
//
// The card of a task changes its section and its assignees in Tasks. Unlike
// the reader, the editor never hides a failure: a refusal, a board the
// reader may not edit and a server down all reject, so that the card can put
// the old value back and say so.
import {
  type TaskEditor,
  type TaskOptions
} from '@/application/ports/TaskEditor'

export interface TaskEditorSubject {
  port: TaskEditor
  /** A board the reader may edit, what it offers, and one of its tasks. */
  board: { boardId: string; taskId: string; options: TaskOptions }
  /** A board the reader may not edit, or that is not there. */
  forbiddenBoardId: string
  /** A section of another board. */
  foreignSectionId: string
  /** A person who is not a member of the board. */
  strangerUserId: string
  /**
   * What the same Tasks then says of the task `board.taskId`: its section
   * and its assignees, by id. Null: it says nothing of it.
   */
  readBack: () => Promise<{
    sectionId: string | null
    assigneeIds: string[]
  } | null>
}

export function describeTaskEditorContract(
  make: () => Promise<TaskEditorSubject>
): void {
  let subject: TaskEditorSubject

  beforeEach(async () => {
    subject = await make()
  })

  it('offers the sections of the board in its order, and its members', async () => {
    expect(await subject.port.readOptions(subject.board.boardId)).toEqual(
      subject.board.options
    )
  })

  it('refuses the options of a board the reader may not edit', async () => {
    await expect(
      subject.port.readOptions(subject.forbiddenBoardId)
    ).rejects.toBeInstanceOf(Error)
  })

  it('moves a task to a section of its board', async () => {
    const { boardId, taskId, options } = subject.board
    const [section] = options.sections

    await expect(
      subject.port.moveTask({ boardId, taskId, sectionId: section?.id ?? null })
    ).resolves.toBeUndefined()
  })

  it('moves a task to no section', async () => {
    const { boardId, taskId } = subject.board

    await expect(
      subject.port.moveTask({ boardId, taskId, sectionId: null })
    ).resolves.toBeUndefined()
  })

  it('refuses a section of another board', async () => {
    const { boardId, taskId } = subject.board

    await expect(
      subject.port.moveTask({
        boardId,
        taskId,
        sectionId: subject.foreignSectionId
      })
    ).rejects.toBeInstanceOf(Error)
  })

  it('refuses to move a task of a board the reader may not edit', async () => {
    await expect(
      subject.port.moveTask({
        boardId: subject.forbiddenBoardId,
        taskId: subject.board.taskId,
        sectionId: null
      })
    ).rejects.toBeInstanceOf(Error)
  })

  it('sets the assignees of a task to members of its board', async () => {
    const { boardId, taskId, options } = subject.board

    await expect(
      subject.port.setAssignees({
        boardId,
        taskId,
        userIds: options.members.map(member => member.userId)
      })
    ).resolves.toBeUndefined()
  })

  it('sets the assignees to nobody', async () => {
    const { boardId, taskId } = subject.board

    await expect(
      subject.port.setAssignees({ boardId, taskId, userIds: [] })
    ).resolves.toBeUndefined()
  })

  it('refuses an assignee who is not a member of the board', async () => {
    const { boardId, taskId } = subject.board

    await expect(
      subject.port.setAssignees({
        boardId,
        taskId,
        userIds: [subject.strangerUserId]
      })
    ).rejects.toBeInstanceOf(Error)
  })

  it('refuses to assign a task of a board the reader may not edit', async () => {
    await expect(
      subject.port.setAssignees({
        boardId: subject.forbiddenBoardId,
        taskId: subject.board.taskId,
        userIds: []
      })
    ).rejects.toBeInstanceOf(Error)
  })

  it('says the section it moved a task to when the task is read again', async () => {
    const { boardId, taskId, options } = subject.board
    const target = options.sections.at(-1)?.id ?? null

    await subject.port.moveTask({ boardId, taskId, sectionId: target })

    expect((await subject.readBack())?.sectionId).toBe(target)
  })

  it('says no section once a task is moved to none', async () => {
    const { boardId, taskId } = subject.board

    await subject.port.moveTask({ boardId, taskId, sectionId: null })

    expect((await subject.readBack())?.sectionId).toBeNull()
  })

  it('says exactly the assignees it set when the task is read again', async () => {
    const { boardId, taskId, options } = subject.board
    const [first] = options.members

    await subject.port.setAssignees({
      boardId,
      taskId,
      userIds: first ? [first.userId] : []
    })

    expect((await subject.readBack())?.assigneeIds).toEqual(
      first ? [first.userId] : []
    )
  })

  it('keeps the task as it was when a change is refused', async () => {
    const { boardId, taskId } = subject.board
    const before = await subject.readBack()

    await subject.port
      .setAssignees({ boardId, taskId, userIds: [subject.strangerUserId] })
      .catch(() => undefined)
    await subject.port
      .moveTask({ boardId, taskId, sectionId: subject.foreignSectionId })
      .catch(() => undefined)

    expect(await subject.readBack()).toEqual(before)
  })
}
