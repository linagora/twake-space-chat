import { type CallError, type CallMember, type CallRing } from '@/domain/call'
import { type Result } from '@/domain/result'

export interface CallServer {
  url: string
  token: string
  isEncrypted: boolean
}

export type MediaKeyListener = (
  key: Uint8Array,
  index: number,
  participantId: string
) => void

export type CallServerResult =
  | { ok: true; server: CallServer }
  | { ok: false; error: CallError; status?: number; errcode?: string }

export interface Calls {
  fetchFocusUrl(): Promise<string | null>
  fetchCallServer(roomId: string, focusUrl: string): Promise<CallServerResult>
  saveJoin(
    roomId: string,
    focusUrl: string,
    options: {
      isVideo: boolean
      isRinging: boolean
      isQuiet?: true
      isEncrypted: boolean
    }
  ): Promise<Result<CallError>>
  fetchCallEncryption(roomId: string): Promise<boolean>
  saveLeave(roomId: string): Promise<void>
  fetchIsJoined(roomId: string): Promise<boolean>
  saveCallThreadRoot(roomId: string, text: string): Promise<void>
  fetchCallMembers(roomId: string): Promise<readonly CallMember[]>
  fetchActiveCallRoomIds(): Promise<readonly string[]>
  fetchRings(): Promise<readonly CallRing[]>
  saveDecline(roomId: string): Promise<void>
  fetchIsRingDeclined(roomId: string): Promise<boolean>
  fetchLeftAt(roomId: string, ownUserId: string): Promise<number | null>
  subscribeMediaKeys(roomId: string, listener: MediaKeyListener): () => void
  subscribe(listener: () => void): () => void
}
