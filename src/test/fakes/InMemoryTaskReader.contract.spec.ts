import { describeTaskReaderContract } from '@/application/ports/contracts/TaskReader.contract'

import { InMemoryTaskReader } from './InMemoryTaskReader'

describe('InMemoryTaskReader as TaskReader', () => {
  describeTaskReaderContract(() => {
    const task = {
      key: 'CHAT-12',
      title: 'Fix the login',
      status: 'In progress',
      done: false,
      assignees: [{ displayName: 'Alice Martin', userId: 'u-alice' }],
      dueDate: '2026-12-24',
      id: 't-12',
      sectionId: 's-progress',
      estimate: 3,
      canEdit: true,
      canMove: true
    }
    return Promise.resolve({
      port: new InMemoryTaskReader({ 'b1/CHAT-12': task }),
      known: { ref: { boardId: 'b1', key: 'CHAT-12' }, task },
      unknown: { boardId: 'b9', key: 'NOPE-1' },
      forbidden: { boardId: 'secret', key: 'CHAT-1' }
    })
  })
})
