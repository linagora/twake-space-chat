import { type MessageSender } from './MessageSender'
import { type RoomManagement } from './RoomManagement'

// What a page that closes asks the homeserver itself: the shared worker goes
// with the last page, and takes its own requests with it
export interface LastRequests {
  saveRedaction: MessageSender['saveRedaction']
  saveLeave: RoomManagement['saveLeave']
}
