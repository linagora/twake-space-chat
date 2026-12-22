import { type BotScopes } from '@/domain/botScopes'
import { type DeletedChats } from '@/domain/deletedChats'
import { type DismissedQuestions } from '@/domain/dismissedQuestions'
import {
  type AnalyticsConsentContent,
  type ArchiveContent,
  type AssistantConsentContent,
  type AssistantRequestContent,
  type AutoTranslateContent,
  type ComposerStyleContent,
  type DirectMigratedContent,
  type DriveSavesContent,
  type EnabledContent,
  type FoldersContent,
  type ForumStatusContent,
  type MeetingContent,
  type PersonalizedContent,
  type PageStyleContent,
  type RoomNotificationPrefsContent,
  type SavedMessagesContent,
  type ThreadPrefsContent,
  type ThreadResolvedContent
} from '@/domain/extensions'
import { type NotificationSchedule } from '@/domain/notificationSchedule'

declare module 'matrix-js-sdk/lib/@types/event' {
  interface RoomAccountDataEvents {
    'app.twake.chat.drive_saves': DriveSavesContent
  }
  interface AccountDataEvents {
    'app.twake.chat.private_receipts': EnabledContent
    'app.twake.chat.autoplay': EnabledContent
    'app.twake.chat.auto_translate': AutoTranslateContent
    'app.twake.chat.composer_style': ComposerStyleContent
    'app.twake.chat.notification_schedule': NotificationSchedule
    'app.twake.chat.personalized': PersonalizedContent
    'app.twake.chat.saved_messages': SavedMessagesContent
    'app.twake.chat.deleted_chats': DeletedChats
    'app.twake.bot.scopes': BotScopes
    'app.twake.chat.dismissed_questions': DismissedQuestions
    'app.twake.chat.question_popups': EnabledContent
    'app.twake.chat.folders': FoldersContent
    'app.twake.chat.thread_prefs': ThreadPrefsContent
    'app.twake.chat.room_notification_prefs': RoomNotificationPrefsContent
    'app.twake.chat.archived_rooms': ArchiveContent
    'app.twake.chat.analytics_consent': AnalyticsConsentContent
    'app.twake.chat.direct_migrated': DirectMigratedContent
    'app.twake.chat.notes_room': { room_id: string }
  }

  interface StateEvents {
    'app.twake.chat.gifs': EnabledContent
    'app.twake.chat.forum_status': ForumStatusContent
    'app.twake.chat.scribe': EnabledContent
    'app.twake.chat.public_page': EnabledContent
    'app.twake.chat.page_style': PageStyleContent
    'app.twake.chat.assistant_request': AssistantRequestContent
    'app.twake.chat.assistant_consent': AssistantConsentContent
    'app.twake.chat.thread_resolved': ThreadResolvedContent
    'app.twake.chat.meeting':
      MeetingContent | { event_id: string } | Record<string, never>
    'org.matrix.msc3401.call.member': Record<string, unknown>
  }

  interface TimelineEvents {
    'org.matrix.msc3381.poll.start': Record<string, unknown>
    'org.matrix.msc3381.poll.response': Record<string, unknown>
    'org.matrix.msc3381.poll.end': Record<string, unknown>
  }
}
