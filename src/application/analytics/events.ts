import { type QuestionKind } from '@/domain/assistantQuestion'
import { type AttachmentKind } from '@/domain/attachment'
import { type AssistantTask } from '@/domain/bot'
import {
  type CallBackgroundEffect,
  type CallDeviceKind,
  type CallMediaKind
} from '@/domain/call'
import { type ComposerStyle } from '@/domain/composerStyle'
import { type InvitationMedium } from '@/domain/contact'
import { type NotificationLevel } from '@/domain/notifications'
import { type RoomTag } from '@/domain/readState'
import {
  type JoinRuleChoice,
  type MemberRole,
  type NewRoomKind,
  type PageAccess
} from '@/domain/roomManagement'
import { type WidthBucket } from '@/domain/screenWidth'
import { type ScribePrompt } from '@/domain/scribe'
import { type ShortcutAction } from '@/domain/shortcuts'
import { type StatusPreset } from '@/domain/text'
import { type TextFormat } from '@/domain/textFormat'
import { type ThreadPref } from '@/domain/threadFollow'

export type InputMethod = 'pointer' | 'keyboard' | 'touch' | 'auto'

export interface SettingsSnapshotEvent {
  name: 'settings_snapshot'
  themeMode: 'light' | 'dark' | 'system'
  language: string
  density: 'comfortable' | 'compact'
  roomOrder: 'recent' | 'sections'
  wallpaper: 'default' | 'none'
  seenStyle: 'ticks' | 'avatars' | 'names'
  markdownPreview: boolean
  textSize: 'small' | 'normal' | 'large'
  highContrast: 'on' | 'off' | 'system'
  grayscale: boolean
  bubbleAlign: 'own-right' | 'left'
  clock: 'auto' | '12h' | '24h'
  popOutCalls: boolean
  isAutoplay: boolean
  composerStyle: 'new' | 'compact'
  composerArm: 'new' | 'compact'
  autoTranslate: string
  browser: 'chrome' | 'edge' | 'firefox' | 'safari' | 'other'
  os: 'mac' | 'windows' | 'linux' | 'ios' | 'android' | 'other'
  isInstalled: boolean
  isEmbedded: boolean
  accountCount: number
  viewport: WidthBucket
  screen: WidthBucket
}

export type UiActionEvent =
  | {
      name: 'ui_clicked'
      target: string
      role: string
      view: string
      input: InputMethod
      checked?: boolean
    }
  | { name: 'page_left'; view: string; durationMs: number }
  | {
      name: 'dialog_left'
      dialog: string
      view: string
      durationMs: number
    }
  | { name: 'session_started' }
  | { name: 'mail_share_cancelled'; input: InputMethod }
  | {
      name: 'ui_rage_clicked'
      target: string
      view: string
      count: number
    }
  | SettingsSnapshotEvent
  | {
      name: 'performance_measured'
      metric:
        | 'INP'
        | 'LCP'
        | 'CLS'
        | 'FCP'
        | 'TTFB'
        | 'room_list'
        | 'accounts_start'
        | 'sso_wait'
        | 'first_rooms'
        | 'room_open'
      value: number
      sampleRate: number
      isEmbedded: boolean
    }
  | { name: 'session_ended'; activeMs: number }
  | { name: 'page_link_copied'; roomId: string; input: InputMethod }
  | { name: 'room_link_copied'; roomId: string; input: InputMethod }
  | {
      name: 'contact_field_copied'
      field: 'username' | 'phone' | 'email'
      input: InputMethod
    }
  | {
      name: 'theme_changed'
      mode: 'light' | 'dark' | 'system'
      input: InputMethod
    }
  | {
      name: 'info_panel_toggled'
      roomId: string
      isOpen: boolean
      input: InputMethod
    }
  | {
      name: 'room_list_folded'
      roomId: string
      isFolded: boolean
      input: InputMethod
    }
  | {
      name: 'call_window_changed'
      roomId: string
      change:
        | 'detached'
        | 'expanded'
        | 'moved'
        | 'resized'
        | 'popped_out'
        | 'popped_in'
      input: InputMethod
    }
  | {
      name: 'call_channel_shown'
      roomId: string
      isShown: boolean
      input: InputMethod
    }
  | {
      name: 'thread_window_minimized'
      roomId: string
      isMinimized: boolean
      input: InputMethod
    }
  | {
      name: 'thread_window_expanded'
      roomId: string
      isExpanded: boolean
      input: InputMethod
    }
  | {
      name: 'thread_room_opened'
      roomId: string
      source: 'subtitle' | 'menu'
      input: InputMethod
    }
  | {
      name: 'phone_number_used'
      roomId: string
      action: 'call' | 'copy'
      input: InputMethod
    }
  | {
      name: 'email_address_used'
      roomId: string
      action: 'compose' | 'open_in_mail'
      input: InputMethod
    }
  | {
      name: 'shared_media_opened'
      roomId: string
      input: InputMethod
    }
  | {
      name: 'shared_tab_opened'
      roomId: string
      tab: 'members' | 'media' | 'links' | 'files'
      input: InputMethod
    }
  | {
      name: 'latest_messages_shown'
      roomId: string
      count: number
      input: InputMethod
    }
  | {
      name: 'mention_jumped'
      roomId: string
      isThread: boolean
      count: number
      input: InputMethod
    }
  | { name: 'room_list_filtered'; input: InputMethod }
  | {
      name: 'voice_room_toggled'
      roomId: string
      isJoining: boolean
      input: InputMethod
    }
  | { name: 'search_result_opened'; roomId: string; input: InputMethod }
  | {
      name: 'direct_conversation_opened_from_banner'
      roomId: string
      input: InputMethod
    }
  | { name: 'former_conversation_opened'; roomId: string; input: InputMethod }
  | { name: 'drive_picker_opened'; roomId: string; input: InputMethod }
  | { name: 'gif_picker_opened'; roomId: string; input: InputMethod }
  | {
      name: 'drive_files_picked'
      roomId: string
      count: number
      as: 'attachment' | 'link'
      input: InputMethod
    }
  | {
      name: 'assistant_panel_toggled'
      roomId: string
      scope: 'room' | 'thread'
      isOpen: boolean
      input: InputMethod
    }
  | {
      name: 'assistant_summary_period_picked'
      roomId: string
      period: 'unread' | 'today' | 'days7' | 'days30' | 'range'
      input: InputMethod
    }
  | { name: 'assistant_panel_ready'; roomId: string; scope: 'room' | 'thread' }
  | { name: 'assistant_panel_failed'; roomId: string; errorCode: string }
  | { name: 'assistant_answer_inserted'; roomId: string; input: InputMethod }
  | {
      name: 'scribe_used'
      roomId: string
      prompt: ScribePrompt
      input: InputMethod
    }
  | {
      name: 'message_translated'
      roomId: string
      prompt: ScribePrompt
      input: InputMethod
    }
  /** The Scribe translated a message by itself, the setting on (D617). */
  | { name: 'message_auto_translated'; roomId: string; prompt: ScribePrompt }
  | {
      name: 'search_match_moved'
      roomId: string
      direction: 'older' | 'newer'
      input: InputMethod
    }
  | {
      name: 'text_formatted'
      roomId: string
      format: TextFormat
      input: InputMethod
    }
  | { name: 'space_folded'; isFolded: boolean; input: InputMethod }
  | {
      name: 'room_section_folded'
      section: 'invites' | 'spaces' | 'channels' | 'directs' | 'low_priority'
      isFolded: boolean
      input: InputMethod
    }
  | {
      name: 'room_list_bulk_action'
      action: 'mark_read' | 'mute' | 'favourite' | 'leave'
      count: number
      input: InputMethod
    }
  | {
      name: 'message_bulk_action'
      roomId: string
      action: 'copy' | 'forward' | 'delete' | 'download'
      count: number
      input: InputMethod
    }
  | {
      name: 'room_list_view_chosen'
      view:
        | 'all'
        | 'unread'
        | 'favourites'
        | 'spaces'
        | 'directs'
        | 'broadcasts'
        | 'folder'
      input: InputMethod
    }
  | {
      name: 'settings_opened'
      what:
        | 'screen'
        | 'account'
        | 'accounts'
        | 'notifications'
        | 'appearance'
        | 'shortcuts'
        | 'archive'
        | 'folders'
        | 'assistant'
        | 'bots'
        | 'analytics'
        | 'security'
        | 'about'
        | 'development'
      input: InputMethod
    }
  | {
      name: 'dev_flag_changed'
      flag: 'meet_iframe'
      value: boolean
      input: InputMethod
    }
  | {
      name: 'display_setting_changed'
      setting:
        | 'clock'
        | 'density'
        | 'room_order'
        | 'text_size'
        | 'bubble_align'
        | 'language'
        | 'do_not_disturb'
        | 'wallpaper'
        | 'seen_style'
        | 'grayscale'
        | 'high_contrast'
        | 'markdown_preview'
        | 'pop_out_calls'
      value: string
      input: InputMethod
    }
  | {
      name: 'personalize_dialog_closed'
      action: 'done'
      input: InputMethod
    }
  | { name: 'common_settings_opened'; input: InputMethod }
  | {
      name: 'bot_token_copied'
      what: 'token' | 'environment'
      input: InputMethod
    }
  | { name: 'bot_scope_saved'; rooms: number | null; input: InputMethod }
  | { name: 'bot_taken_over'; roomId: string; input: InputMethod }
  | { name: 'recovery_key_copied'; input: InputMethod }
  | { name: 'user_id_copied'; input: InputMethod }
  | { name: 'invite_link_copied'; input: InputMethod }
  | { name: 'invite_link_shared'; input: InputMethod }
  | { name: 'contact_shared'; method: 'share' | 'copy'; input: InputMethod }
  | { name: 'message_copied'; roomId: string; input: InputMethod }
  | { name: 'message_web_link_copied'; roomId: string; input: InputMethod }
  | { name: 'attachment_saved_to_drive'; roomId: string; input: InputMethod }
  | { name: 'attachment_opened_in_drive'; roomId: string; input: InputMethod }
  | {
      name: 'attachment_organized_in_drive'
      roomId: string
      input: InputMethod
    }
  | { name: 'help_opened'; input: InputMethod }
  | { name: 'help_menu_opened'; input: InputMethod }
  | {
      name: 'shortcuts_opened'
      source: 'help_menu' | 'quick_search'
      input: InputMethod
    }
  /** A key of Settings › Shortcuts pressed, and it acted (Spotchat sends quick_switcher_opened). */
  | { name: 'shortcut_used'; action: ShortcutAction; input: InputMethod }
  | { name: 'shortcut_changed'; action: ShortcutAction; input: InputMethod }
  | { name: 'shortcut_reset'; action: ShortcutAction; input: InputMethod }
  | { name: 'account_added'; method: 'sso' | 'password'; input: InputMethod }
  | { name: 'account_switched'; input: InputMethod }
  | {
      name: 'account_signed_out'
      scope: 'this' | 'all'
      input: InputMethod
    }
  | { name: 'support_opened'; input: InputMethod }
  | { name: 'support_open_failed'; errorCode: string }
  | {
      name: 'app_frame_used'
      target: 'discussions' | 'contacts' | 'activity' | 'account'
      input: InputMethod
    }
  | { name: 'attachment_viewed'; roomId: string; input: InputMethod }
  | {
      name: 'attachment_stepped'
      roomId: string
      direction: 'previous' | 'next'
      input: InputMethod
    }
  | { name: 'pinned_message_opened'; roomId: string; input: InputMethod }
  /** « See all » of the meetings of a room, in its info pane. */
  | { name: 'room_meetings_opened'; roomId: string; input: InputMethod }
  | { name: 'quoted_message_opened'; roomId: string; input: InputMethod }
  | { name: 'assistant_privacy_opened'; roomId: string; input: InputMethod }
  | { name: 'saved_message_opened'; roomId: string; input: InputMethod }
  | { name: 'room_date_jumped'; roomId: string; input: InputMethod }
  | { name: 'room_start_jumped'; roomId: string; input: InputMethod }
  | {
      name: 'meeting_form_opened'
      input: InputMethod
    }
  | {
      name: 'meeting_form_closed'
      outcome: 'created' | 'cancelled' | 'unavailable'
      attendeeCount: number
      missingCount: number
    }
  | {
      name: 'task_form_opened'
      input: InputMethod
    }
  | {
      name: 'task_form_closed'
      outcome: 'created' | 'cancelled' | 'unavailable'
    }
  | {
      name: 'doc_form_opened'
      input: InputMethod
    }
  | {
      name: 'doc_form_closed'
      outcome: 'created' | 'cancelled' | 'unavailable'
    }
  | {
      name: 'doc_link_opened'
    }
  | {
      name: 'task_card_section_changed'
    }
  | {
      name: 'task_card_assignees_changed'
      count: number
    }
  | {
      name: 'meeting_answer_opened'
      roomId: string
      answer: 'accepted' | 'declined'
    }
  | {
      name: 'profile_email_opened'
      hasTwakeMail: boolean
      isInWindow: boolean
      input: InputMethod
    }
  | {
      name: 'profile_email_closed'
      outcome: 'sent' | 'draft' | 'cancelled'
    }
  | { name: 'quick_switcher_opened'; input: InputMethod }
  | { name: 'quick_switcher_create_chosen'; input: InputMethod }
  | { name: 'quick_switcher_address_chosen'; input: InputMethod }
  | {
      name: 'quick_switcher_room_opened'
      input: InputMethod
      isFromDirectory: boolean
      isMessage: boolean
    }
  | { name: 'room_list_message_opened'; input: InputMethod }
  | { name: 'room_mention_inserted'; roomId: string; input: InputMethod }
  | { name: 'replacement_room_opened'; roomId: string; input: InputMethod }
  | {
      name: 'room_link_card_opened'
      roomId: string
      input: InputMethod
      isButton: boolean
    }
  | { name: 'inbox_room_opened'; roomId: string; input: InputMethod }
  | { name: 'activity_reaction_opened'; roomId: string; input: InputMethod }
  | { name: 'activity_missed_call_opened'; roomId: string; input: InputMethod }
  | { name: 'activity_missed_call_back'; roomId: string; input: InputMethod }
  | {
      name: 'activity_filter_changed'
      filter: 'all' | 'unread' | 'mentions' | 'replies' | 'saved'
      input: InputMethod
    }
  | { name: 'attachment_discarded'; roomId: string; input: InputMethod }
  | { name: 'voice_recording_started'; roomId: string; input: InputMethod }
  | { name: 'voice_recording_cancelled'; roomId: string; input: InputMethod }
  | {
      name: 'voice_message_sent'
      roomId: string
      durationMs: number
      isAtLimit: boolean
      input: InputMethod
    }
  | { name: 'voice_message_played'; roomId: string; input: InputMethod }
  | { name: 'audio_played'; roomId: string; input: InputMethod }
  | {
      name: 'room_search_advanced_toggled'
      roomId: string
      isOpen: boolean
      input: InputMethod
    }

export type AnalyticsEvent =
  | UiActionEvent
  | {
      name: 'call_started'
      roomId: string
      isVideo: boolean
      isQuiet?: true
      input: InputMethod
    }
  | { name: 'call_joined'; roomId: string }
  | { name: 'call_failed'; roomId: string; errorCode: string }
  | { name: 'call_left'; roomId: string; input: InputMethod }
  | { name: 'call_disconnected'; roomId: string; reason: string }
  | { name: 'call_declined'; roomId: string; input: InputMethod }
  | {
      name: 'call_media_toggled'
      roomId: string
      kind: CallMediaKind
      isOn: boolean
      input: InputMethod
    }
  | {
      name: 'call_device_switched'
      roomId: string
      kind: CallDeviceKind
      input: InputMethod
    }
  | {
      name: 'call_background_changed'
      effect: CallBackgroundEffect
      input: InputMethod
    }
  | {
      name: 'call_recording_toggled'
      roomId: string
      isOn: boolean
      input: InputMethod
    }
  | { name: 'call_subtitles_started'; roomId: string; input: InputMethod }
  | {
      name: 'call_transcription_toggled'
      roomId: string
      isOn: boolean
      input: InputMethod
    }
  | {
      name: 'call_hand_toggled'
      roomId: string
      isRaised: boolean
      input: InputMethod
    }
  | {
      name: 'call_meet_action_failed'
      roomId: string
      action: 'recording' | 'subtitles' | 'transcription' | 'hand'
      errorCode: string
    }
  | { name: 'analytics_consent_given'; input: InputMethod }
  | { name: 'room_marked_read'; roomId: string; input: InputMethod }
  | { name: 'room_marked_read_succeeded'; roomId: string; receiptCount: number }
  | { name: 'room_marked_read_failed'; roomId: string; errorCode: string }
  | { name: 'room_marked_unread'; roomId: string; input: InputMethod }
  | {
      name: 'room_tag_changed'
      roomId: string
      tag: RoomTag | 'none'
      input: InputMethod
    }
  | { name: 'room_tag_failed'; roomId: string; errorCode: string }
  | {
      name: 'room_notification_prefs_changed'
      roomId: string
      followAllThreads: boolean
      badgeEveryMessage: boolean
      desktop: boolean
      mobile: boolean
      suppressRoomMention: boolean
      isTimedMute: boolean
      input: InputMethod
    }
  | {
      name: 'room_notification_prefs_failed'
      roomId: string
      errorCode: string
    }
  | {
      name: 'room_folder_changed'
      roomId: string
      isIn: boolean
      input: InputMethod
    }
  | { name: 'room_folder_failed'; roomId: string; errorCode: string }
  | { name: 'folders_saved'; count: number; input: InputMethod }
  | { name: 'folders_failed'; errorCode: string }
  | {
      name: 'room_created'
      kind: NewRoomKind
      isInSpace: boolean
      isPublic: boolean
      isEncrypted: boolean
      access?: PageAccess
      input: InputMethod
    }
  | { name: 'room_create_failed'; errorCode: string }
  | { name: 'direct_room_created'; input: InputMethod }
  | { name: 'direct_room_create_failed'; errorCode: string }
  | {
      name: 'mail_shared'
      roomId: string
      hasComment: boolean
      input: InputMethod
    }
  | { name: 'mail_share_failed'; errorCode: string }
  | { name: 'notes_room_opened'; input: InputMethod }
  | { name: 'notes_room_open_failed'; errorCode: string }
  | { name: 'assistant_opened'; input: InputMethod }
  | { name: 'assistant_question_shown'; roomId: string; kind: QuestionKind }
  | {
      name: 'assistant_question_answered'
      roomId: string
      answer: 'yes' | 'no'
      input: InputMethod
      surface: 'card' | 'inline'
      kind: QuestionKind
    }
  | {
      name: 'assistant_question_opened'
      roomId: string
      input: InputMethod
      kind: QuestionKind
    }
  | {
      name: 'assistant_question_dismissed'
      roomId: string
      input: InputMethod
      kind: QuestionKind
    }
  | {
      name: 'assistant_question_text_toggled'
      roomId: string
      isExpanded: boolean
    }
  | {
      name: 'assistant_question_popups_changed'
      isEnabled: boolean
      input: InputMethod
    }
  | { name: 'assistant_question_dismiss_failed'; errorCode: string }
  | { name: 'assistant_question_popups_failed'; errorCode: string }
  | { name: 'assistant_open_failed'; errorCode: string }
  | { name: 'assistant_activated'; input: InputMethod }
  | { name: 'assistant_activate_failed'; errorCode: string }
  | { name: 'assistant_invited'; roomId: string; input: InputMethod }
  | { name: 'assistant_requested'; roomId: string; input: InputMethod }
  | { name: 'assistant_request_failed'; roomId: string; errorCode: string }
  | {
      name: 'assistant_request_answered'
      roomId: string
      accepted: boolean
      input: InputMethod
    }
  | { name: 'assistant_answer_failed'; roomId: string; errorCode: string }
  | { name: 'assistant_removed'; roomId: string; input: InputMethod }
  | { name: 'assistant_remove_failed'; roomId: string; errorCode: string }
  | { name: 'assistant_invite_failed'; roomId: string; errorCode: string }
  | {
      name: 'assistant_suggestions_changed'
      enabled: boolean
      input: InputMethod
    }
  | { name: 'assistant_suggestions_failed'; errorCode: string }
  | { name: 'bot_created'; input: InputMethod }
  | { name: 'bot_renamed'; input: InputMethod }
  | { name: 'bot_agent_token_issued'; input: InputMethod }
  | { name: 'bot_suspended'; input: InputMethod }
  | { name: 'bot_removed'; input: InputMethod }
  | {
      name: 'bot_failed'
      action: 'create' | 'rename' | 'issue_token' | 'suspend' | 'remove'
      errorCode: string
    }
  | { name: 'assistant_recovery_asked' }
  | { name: 'assistant_recovery_failed' }
  | { name: 'invite_answered'; accept: boolean; input: InputMethod }
  | { name: 'invite_answer_failed'; errorCode: string }
  | { name: 'room_joined'; input: InputMethod }
  | { name: 'room_join_failed'; errorCode: string }
  | { name: 'room_left'; roomId: string; input: InputMethod }
  | { name: 'room_leave_failed'; roomId: string; errorCode: string }
  | { name: 'room_forgotten'; roomId: string; input: InputMethod }
  | { name: 'room_forget_failed'; roomId: string; errorCode: string }
  | { name: 'member_invited'; roomId: string; input: InputMethod }
  | { name: 'member_invite_failed'; roomId: string; errorCode: string }
  | { name: 'channel_suggestions_enabled'; roomId: string; input: InputMethod }
  | { name: 'channel_suggestions_disabled'; roomId: string; input: InputMethod }
  | {
      name: 'channel_suggestions_toggle_failed'
      roomId: string
      errorCode: string
    }
  | { name: 'channel_gifs_enabled'; roomId: string; input: InputMethod }
  | { name: 'channel_gifs_disabled'; roomId: string; input: InputMethod }
  | { name: 'channel_gifs_toggle_failed'; roomId: string; errorCode: string }
  | {
      name: 'space_members_add_channels_enabled'
      spaceId: string
      input: InputMethod
    }
  | {
      name: 'space_members_add_channels_disabled'
      spaceId: string
      input: InputMethod
    }
  | {
      name: 'space_members_add_channels_toggle_failed'
      spaceId: string
      errorCode: string
    }
  | { name: 'channel_scribe_enabled'; roomId: string; input: InputMethod }
  | { name: 'channel_scribe_disabled'; roomId: string; input: InputMethod }
  | { name: 'channel_scribe_toggle_failed'; roomId: string; errorCode: string }
  | { name: 'room_encryption_enabled'; roomId: string; input: InputMethod }
  | { name: 'room_encryption_failed'; roomId: string; errorCode: string }
  | { name: 'channel_public_page_enabled'; roomId: string; input: InputMethod }
  | { name: 'channel_public_page_disabled'; roomId: string; input: InputMethod }
  | {
      name: 'channel_public_page_toggle_failed'
      roomId: string
      errorCode: string
    }
  | { name: 'member_removed'; roomId: string; input: InputMethod }
  | { name: 'member_remove_failed'; roomId: string; errorCode: string }
  | {
      name: 'room_reported'
      roomId: string
      hasReason: boolean
      input: InputMethod
    }
  | { name: 'room_report_failed'; roomId: string; errorCode: string }
  | { name: 'member_banned'; roomId: string; input: InputMethod }
  | { name: 'member_ban_failed'; roomId: string; errorCode: string }
  | { name: 'member_unbanned'; roomId: string; input: InputMethod }
  | { name: 'member_unban_failed'; roomId: string; errorCode: string }
  | {
      name: 'member_read_only_changed'
      roomId: string
      readOnly: boolean
      input: InputMethod
    }
  | {
      name: 'member_read_only_change_failed'
      roomId: string
      errorCode: string
    }
  | { name: 'ownership_transferred'; roomId: string; input: InputMethod }
  | { name: 'ownership_transfer_failed'; roomId: string; errorCode: string }
  | {
      name: 'room_settings_saved'
      roomId: string
      field: 'name' | 'topic' | 'avatar' | 'access'
      input: InputMethod
      joinRule?: JoinRuleChoice
      isListed?: boolean
    }
  | { name: 'room_settings_save_failed'; roomId: string; errorCode: string }
  | {
      name: 'room_moved_to_space'
      roomId: string
      isInSpace: boolean
      input: InputMethod
    }
  | { name: 'room_move_failed'; roomId: string; errorCode: string }
  | {
      name: 'space_marked_read'
      roomId: string
      roomCount: number
      input: InputMethod
    }
  | { name: 'room_marked_unread_failed'; roomId: string; errorCode: string }
  | {
      name: 'message_sent'
      roomId: string
      input: InputMethod
      isReply: boolean
      mentionCount: number
      isBotCommand: boolean
      isSilent?: boolean
    }
  | { name: 'message_retried'; roomId: string; input: InputMethod }
  | { name: 'message_discarded'; roomId: string; input: InputMethod }
  | { name: 'message_discard_failed'; roomId: string; errorCode: string }
  | { name: 'message_edited'; roomId: string; input: InputMethod }
  | { name: 'message_edit_succeeded'; roomId: string }
  | { name: 'message_edit_failed'; roomId: string; errorCode: string }
  | { name: 'message_scheduled'; roomId: string; input: InputMethod }
  | { name: 'message_schedule_failed'; roomId: string; errorCode: string }
  | { name: 'scheduled_message_cancelled'; roomId: string; input: InputMethod }
  | { name: 'scheduled_message_sent_now'; roomId: string; input: InputMethod }
  | { name: 'scheduled_message_edited'; roomId: string; input: InputMethod }
  | {
      name: 'scheduled_message_rescheduled'
      roomId: string
      input: InputMethod
    }
  | { name: 'message_link_copied'; roomId: string; input: InputMethod }
  | { name: 'message_link_copy_failed'; roomId: string; errorCode: string }
  | {
      name: 'message_deleted'
      roomId: string
      own: boolean
      input: InputMethod
    }
  | { name: 'message_delete_succeeded'; roomId: string }
  | { name: 'message_delete_failed'; roomId: string; errorCode: string }
  | { name: 'message_moved_to_thread'; roomId: string; input: InputMethod }
  | { name: 'message_move_to_thread_failed'; roomId: string; errorCode: string }
  | { name: 'person_ignored'; isIgnored: boolean; input: InputMethod }
  | { name: 'person_ignore_failed'; errorCode: string }
  | {
      name: 'message_reported'
      roomId: string
      hasReason: boolean
      input: InputMethod
    }
  | { name: 'message_report_failed'; roomId: string; errorCode: string }
  | {
      name: 'message_forwarded'
      roomId: string
      toRoomId: string
      input: InputMethod
    }
  | { name: 'message_forward_failed'; roomId: string; errorCode: string }
  | {
      name: 'message_asked_assistant'
      roomId: string
      input: InputMethod
      task?: AssistantTask
    }
  | { name: 'message_ask_assistant_failed'; roomId: string; errorCode: string }
  | {
      name: 'message_pinned'
      roomId: string
      isPinned: boolean
      count: number
      input: InputMethod
    }
  | { name: 'message_pin_failed'; roomId: string; errorCode: string }
  | {
      name: 'meeting_associated'
      roomId: string
      source: 'new' | 'picked' | 'card'
      input: InputMethod
    }
  | { name: 'meeting_associate_failed'; roomId: string; errorCode: string }
  | { name: 'meeting_shared_again'; roomId: string; input: InputMethod }
  | { name: 'meeting_share_failed'; roomId: string; errorCode: string }
  | { name: 'meeting_removed'; roomId: string; input: InputMethod }
  | { name: 'meeting_remove_failed'; roomId: string; errorCode: string }
  | {
      name: 'message_saved'
      roomId: string
      isSaved: boolean
      input: InputMethod
    }
  | { name: 'message_save_failed'; roomId: string; errorCode: string }
  | {
      name: 'message_history_opened'
      roomId: string
      versionCount: number
      input: InputMethod
    }
  | {
      name: 'message_readers_opened'
      roomId: string
      readerCount: number
      input: InputMethod
    }
  | {
      name: 'reaction_toggled'
      roomId: string
      input: InputMethod
      isAdded: boolean
    }
  | { name: 'reaction_toggle_succeeded'; roomId: string }
  | { name: 'reaction_toggle_failed'; roomId: string; errorCode: string }
  | { name: 'message_send_succeeded'; roomId: string }
  | { name: 'message_send_failed'; roomId: string; errorCode: string }
  | {
      name: 'device_verification_submitted'
      method: 'recovery_key'
      input: InputMethod
    }
  | { name: 'device_verification_succeeded'; method: 'recovery_key' }
  | {
      name: 'device_verification_failed'
      method: 'recovery_key'
      errorCode: string
    }
  | { name: 'history_restore_requested'; input: InputMethod }
  | { name: 'history_restore_succeeded' }
  | { name: 'history_restore_failed'; errorCode: string }
  | { name: 'older_messages_requested'; roomId: string; input: InputMethod }
  | { name: 'older_messages_loaded'; roomId: string }
  | { name: 'older_messages_failed'; roomId: string; errorCode: string }
  | { name: 'recovery_setup_requested'; input: InputMethod }
  | { name: 'recovery_setup_succeeded' }
  | { name: 'recovery_setup_failed'; errorCode: string }
  | {
      name: 'verification_requested'
      input: InputMethod
      target: 'this_device' | 'other_device' | 'person'
    }
  | { name: 'verification_accepted'; input: InputMethod }
  | { name: 'verification_compared'; input: InputMethod; isSame: boolean }
  | { name: 'verification_emojis_chosen'; input: InputMethod }
  | { name: 'verification_scan_confirmed'; input: InputMethod; isOk: boolean }
  | { name: 'verification_qr_scanned'; input: InputMethod }
  | { name: 'verification_cancelled'; input: InputMethod }
  | { name: 'verification_failed'; errorCode: string }
  | { name: 'identity_change_approved'; input: InputMethod }
  | { name: 'identity_change_approve_failed'; errorCode: string }
  | { name: 'device_removed'; count: number; input: InputMethod }
  | { name: 'device_renamed'; input: InputMethod }
  | { name: 'device_rename_failed'; errorCode: string }
  | { name: 'device_block_changed'; isBlocked: boolean; input: InputMethod }
  | { name: 'device_block_failed'; errorCode: string }
  | { name: 'device_remove_failed'; errorCode: string }
  | { name: 'new_device_answered'; wasMe: boolean; input: InputMethod }
  | { name: 'identity_reset_requested'; input: InputMethod }
  | { name: 'identity_reset_failed'; errorCode: string }
  | { name: 'identity_reset_succeeded'; keySaved: boolean }
  | { name: 'room_session_discarded'; roomId: string; input: InputMethod }
  | { name: 'room_session_discard_failed'; roomId: string; errorCode: string }
  | {
      name: 'profile_opened'
      roomId: string
      input: InputMethod
      source:
        | 'author'
        | 'mention'
        | 'warning'
        | 'account_menu'
        | 'header_menu'
        | 'member'
    }
  | {
      name: 'member_role_changed'
      roomId: string
      role: MemberRole
      input: InputMethod
    }
  | { name: 'member_role_change_failed'; roomId: string; errorCode: string }
  | {
      name: 'attachment_sent'
      roomId: string
      kind: AttachmentKind
      hasCaption: boolean
      input: InputMethod
    }
  | {
      name: 'attachment_send_succeeded'
      roomId: string
      kind: AttachmentKind
    }
  | { name: 'attachment_send_failed'; roomId: string; errorCode: string }
  | { name: 'attachment_opened'; roomId: string; input: InputMethod }
  | { name: 'attachment_open_failed'; roomId: string; errorCode: string }
  | {
      name: 'room_notifications_changed'
      roomId: string
      level: NotificationLevel
      input: InputMethod
    }
  | { name: 'chat_deleted'; roomId: string; input: InputMethod }
  | { name: 'chat_delete_failed'; roomId: string; errorCode: string }
  | { name: 'chat_delete_undone'; roomId: string; input: InputMethod }
  | { name: 'chat_delete_undo_failed'; roomId: string; errorCode: string }
  | { name: 'room_notifications_succeeded'; roomId: string }
  | { name: 'room_notifications_failed'; roomId: string; errorCode: string }
  | {
      name: 'notification_settings_changed'
      directMessages: 'all' | 'mentions'
      groups: 'all' | 'mentions'
      mentionsOfMe: boolean
      invitations: boolean
      memberEvents: boolean
      notices: boolean
      input: InputMethod
    }
  | { name: 'notification_settings_failed'; errorCode: string }
  | { name: 'private_receipts_changed'; isPrivate: boolean; input: InputMethod }
  | { name: 'private_receipts_failed'; errorCode: string }
  | { name: 'autoplay_changed'; isAutoplay: boolean; input: InputMethod }
  | { name: 'autoplay_failed'; errorCode: string }
  | {
      name: 'auto_translate_changed'
      prompt: ScribePrompt | null
      input: InputMethod
    }
  | { name: 'auto_translate_failed'; errorCode: string }
  | {
      name: 'composer_style_changed'
      style: ComposerStyle
      input: InputMethod
      source: 'dialog' | 'settings'
      preselected?: ComposerStyle
      kept?: boolean
      viewport: WidthBucket
      screen: WidthBucket
    }
  | { name: 'composer_style_failed'; errorCode: string }
  | {
      name: 'notification_schedule_changed'
      enabled: boolean
      days: number
      start: string
      end: string
      input: InputMethod
    }
  | { name: 'notification_schedule_failed'; errorCode: string }
  | {
      name: 'notification_device_changed'
      browser: boolean
      sound: boolean
      showText: boolean
      permission: 'default' | 'granted' | 'denied' | 'unsupported'
      input: InputMethod
    }
  | {
      name: 'room_search_submitted'
      roomId: string
      input: InputMethod
      hasAuthorFilter: boolean
      hasDateFilter: boolean
      hasFileFilter: boolean
    }
  | {
      name: 'room_search_completed'
      roomId: string
      resultCount: number
      isComplete: boolean
    }
  | { name: 'room_search_failed'; roomId: string; errorCode: string }
  | { name: 'room_search_older_requested'; roomId: string }
  | {
      name: 'room_search_older_ended'
      roomId: string
      pages: number
      resultCount: number
      stop: 'found' | 'start' | 'cap' | 'stopped' | 'failed'
      errorCode?: string
    }
  | { name: 'contacts_searched'; input: InputMethod; resultCount: number }
  // Never what was searched, nor its length
  | { name: 'messages_searched'; resultCount: number }
  | { name: 'public_rooms_searched'; resultCount: number }
  | { name: 'public_rooms_browsed'; resultCount: number }
  | { name: 'picked_person_removed'; input: InputMethod }
  | {
      name: 'page_followed'
      access: 'open' | 'approval'
      input: InputMethod
    }
  | { name: 'page_follow_failed'; errorCode: string }
  | {
      name: 'follow_request_answered'
      roomId: string
      accept: boolean
      input: InputMethod
    }
  | { name: 'follow_request_answer_failed'; roomId: string; errorCode: string }
  | {
      name: 'page_style_saved'
      roomId: string
      field: 'cover' | 'accent_color'
      input: InputMethod
      color?: string
    }
  | { name: 'page_style_save_failed'; roomId: string; errorCode: string }
  | {
      name: 'invitation_sent'
      medium: InvitationMedium | 'unknown'
      input: InputMethod
    }
  | { name: 'invitation_succeeded'; medium: InvitationMedium }
  | { name: 'invitation_failed'; errorCode: string }
  | { name: 'contact_added'; input: InputMethod }
  | { name: 'contact_add_failed'; errorCode: string }
  | { name: 'contact_updated'; input: InputMethod }
  | { name: 'contact_update_failed'; errorCode: string }
  | { name: 'contact_removed'; input: InputMethod }
  | { name: 'contact_remove_failed'; errorCode: string }
  | {
      name: 'room_opened'
      roomId: string
      input: InputMethod
      kind: 'direct' | 'discussion' | 'broadcast' | 'space' | 'unknown'
    }
  | { name: 'more_rooms_requested' }
  | { name: 'thread_opened'; roomId: string; input: InputMethod }
  | {
      name: 'thread_reply_sent'
      roomId: string
      input: InputMethod
      isReply: boolean
      mentionCount: number
      isBotCommand: boolean
    }
  | { name: 'thread_reply_succeeded'; roomId: string }
  | {
      name: 'thread_resolved_changed'
      roomId: string
      isResolved: boolean
      input: InputMethod
    }
  | { name: 'thread_resolved_failed'; roomId: string; errorCode: string }
  | {
      name: 'thread_follow_changed'
      roomId: string
      pref: ThreadPref
      input: InputMethod
    }
  | { name: 'thread_follow_failed'; roomId: string; errorCode: string }
  | { name: 'thread_reply_failed'; roomId: string; errorCode: string }
  | {
      name: 'status_set'
      isCleared: boolean
      input: InputMethod
      preset?: StatusPreset
    }
  | { name: 'status_preset_set'; preset: StatusPreset; input: InputMethod }
  | { name: 'status_set_failed'; errorCode: string }
  | {
      name: 'own_profile_saved'
      hasName: boolean
      picture: 'kept' | 'changed' | 'removed'
      input: InputMethod
    }
  | { name: 'own_profile_save_failed'; errorCode: string }
  | {
      name: 'contacts_visibility_changed'
      visibility: 'private' | 'contacts' | 'public'
      input: InputMethod
    }
  | { name: 'contacts_visibility_failed'; errorCode: string }
  | {
      name: 'poll_created'
      roomId: string
      answerCount: number
      input: InputMethod
    }
  | { name: 'poll_create_failed'; roomId: string; errorCode: string }
  | { name: 'poll_voted'; roomId: string; input: InputMethod }
  | { name: 'poll_vote_failed'; roomId: string; errorCode: string }
  | { name: 'poll_ended'; roomId: string; input: InputMethod }
  | { name: 'poll_end_failed'; roomId: string; errorCode: string }
  | { name: 'poll_edited'; roomId: string; input: InputMethod }
  | { name: 'poll_edit_failed'; roomId: string; errorCode: string }
  // Never the title nor the text of a post
  | {
      name: 'forum_post_created'
      roomId: string
      kind: 'bug' | 'idea'
      input: InputMethod
    }
  | { name: 'forum_post_create_failed'; roomId: string; errorCode: string }
  | {
      name: 'forum_vote_toggled'
      roomId: string
      isVoted: boolean
      input: InputMethod
    }
  | { name: 'forum_vote_failed'; roomId: string; errorCode: string }
  | {
      name: 'forum_status_set'
      roomId: string
      status: 'review' | 'confirmed' | 'planned' | 'in_progress' | 'done'
      input: InputMethod
    }
  | { name: 'forum_status_failed'; roomId: string; errorCode: string }
  // Never what was searched: it reaches Klipy through ToM, not us (D63)
  | { name: 'gif_sent'; roomId: string; input: InputMethod }
  | { name: 'gif_download_failed'; roomId: string; errorCode: string }
