// One suite of behaviours for `TaskReader`, run against the in-memory fake
// (`npm test`) and against the adapter of Twake Tasks with its server played
// (`TwakeTaskReader.spec.ts`), so that the two keep saying the same (D446).
//
// A card under a message shows a task read when the message is shown: the
// port answers the task, or null for a task that is not there and for one
// the reader may not see, never telling the two apart.
import {
  type TaskReader,
  type TaskSummary
} from '@/application/ports/TaskReader'

export interface TaskReaderSubject {
  port: TaskReader
  /** A task the reader sees, and what the port must say of it. */
  known: { ref: { boardId: string; key: string }; task: TaskSummary }
  /** A board and a key that no task has. */
  unknown: { boardId: string; key: string }
  /** A task of a board the reader is not a member of. */
  forbidden: { boardId: string; key: string }
}

export function describeTaskReaderContract(
  make: () => Promise<TaskReaderSubject>
): void {
  let subject: TaskReaderSubject

  beforeEach(async () => {
    subject = await make()
  })

  it('reads a task the reader sees', async () => {
    expect(await subject.port.readTask(subject.known.ref)).toEqual(
      subject.known.task
    )
  })

  it('says null, and does not fail, for a task that is not there', async () => {
    expect(await subject.port.readTask(subject.unknown)).toBeNull()
  })

  it('says null for a task of a board the reader may not see', async () => {
    expect(await subject.port.readTask(subject.forbidden)).toBeNull()
  })

  it('does not take the key of one board for the same key of another', async () => {
    const { ref } = subject.known

    expect(
      await subject.port.readTask({
        boardId: subject.unknown.boardId,
        key: ref.key
      })
    ).toBeNull()
  })
}
