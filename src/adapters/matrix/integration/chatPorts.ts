import { type MatrixChatRepository } from '../MatrixChatRepository'

/** The ports a use case takes, from the parts of a real repository. */
export function chatPorts(repository: MatrixChatRepository): {
  chatRepository: MatrixChatRepository
  timelines: MatrixChatRepository['timelines']
  messageSender: MatrixChatRepository['messageSender']
  notificationRules: MatrixChatRepository['notificationRules']
  accountPrefs: MatrixChatRepository['accountPrefs']
  roomList: MatrixChatRepository['roomList']
} {
  return {
    chatRepository: repository,
    timelines: repository.timelines,
    messageSender: repository.messageSender,
    notificationRules: repository.notificationRules,
    accountPrefs: repository.accountPrefs,
    roomList: repository.roomList
  }
}
