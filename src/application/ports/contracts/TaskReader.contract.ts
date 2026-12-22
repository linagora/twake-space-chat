import {
  type TaskReader,
  type TaskSummary
} from '@/application/ports/TaskReader'

export interface TaskReaderSubject {
  port: TaskReader
  known: { ref: { boardId: string; key: string }; task: TaskSummary }
  unknown: { boardId: string; key: string }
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
