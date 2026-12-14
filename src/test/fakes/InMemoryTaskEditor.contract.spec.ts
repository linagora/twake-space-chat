import { describeTaskEditorContract } from '@/application/ports/contracts/TaskEditor.contract'

import { InMemoryTaskEditor } from './InMemoryTaskEditor'
import { InMemoryTaskReader } from './InMemoryTaskReader'

describe('InMemoryTaskEditor as TaskEditor', () => {
  describeTaskEditorContract(() => {
    const options = {
      sections: [
        { id: 's-todo', name: 'To do' },
        { id: 's-progress', name: 'In progress' }
      ],
      members: [
        { userId: 'u-alice', displayName: 'Alice Martin' },
        { userId: 'u-bob', displayName: 'Bob Durand' }
      ]
    }
    const reader = new InMemoryTaskReader({
      'b1/CHAT-12': {
        key: 'CHAT-12',
        title: 'Fix the login',
        status: 'To do',
        done: false,
        assignees: [{ displayName: 'Bob Durand', userId: 'u-bob' }],
        dueDate: null,
        id: 't-12',
        sectionId: 's-todo',
        estimate: null,
        canEdit: true,
        canMove: true
      }
    })
    return Promise.resolve({
      port: new InMemoryTaskEditor({ b1: options }, reader),
      board: { boardId: 'b1', taskId: 't-12', options },
      forbiddenBoardId: 'secret',
      foreignSectionId: 's-elsewhere',
      strangerUserId: 'u-stranger',
      readBack: async () => {
        const task = await reader.readTask({ boardId: 'b1', key: 'CHAT-12' })
        return (
          task && {
            sectionId: task.sectionId,
            assigneeIds: task.assignees.flatMap(who => who.userId ?? [])
          }
        )
      }
    })
  })
})
