import { type CreatedMeeting } from '@/domain/meeting'

export interface MeetingDraft {
  attendees: readonly string[]
}

export type MeetingAnswer = 'ACCEPTED' | 'DECLINED'

export type MeetingPartstat = MeetingAnswer | 'TENTATIVE'

export interface MeetingScheduleEvents {
  onReady: () => void
  onHideCross: () => void
}

export interface MeetingScheduler {
  isSignedIn: () => boolean
  signIn: () => Promise<void>
  schedule: (
    container: HTMLElement,
    draft: MeetingDraft,
    events: MeetingScheduleEvents
  ) => Promise<CreatedMeeting | null>
  pickEvent: (
    container: HTMLElement,
    events: MeetingScheduleEvents
  ) => Promise<CreatedMeeting | null>
  openEvent: (
    container: HTMLElement,
    request: {
      uid: string
      partstat: MeetingAnswer
      title: string
      start: string
    },
    events: MeetingScheduleEvents
  ) => Promise<MeetingPartstat | null>
  stop: () => void
}
