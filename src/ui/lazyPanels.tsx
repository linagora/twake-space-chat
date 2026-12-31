import {
  Fragment,
  lazy,
  Suspense,
  type ComponentProps,
  type ComponentType,
  type ReactElement,
  type ReactNode,
  useState
} from 'react'

import { requestVersionCheck } from '@linagora/twake-react-new-version'

import { isTeamsTab } from '@/app/teamsTab'
import { type DriveShareLink } from '@/domain/driveShare'
import { type TaskLink } from '@/domain/task'
import { PickerPlaceholder } from '@/ds/EmojiPicker/PickerPlaceholder'

import { type AddAccountDialog as AddAccountDialogType } from './AddAccountDialog'
import { type MessageSelectionBar as MessageSelectionBarType } from './MessageSelectionBar'
import { PanelLoadFailed } from './PanelLoadFailed'
import { loadEmojiCatalog } from './emojis'
import { ForumSkeleton } from './forum/ForumSkeleton'

const loaders = {
  CallView: () =>
    import('./calls/CallView').then(module => ({ default: module.CallView })),
  PollDialog: () =>
    import('./PollDialog').then(module => ({ default: module.PollDialog })),
  MeetingDialog: () =>
    import('./MeetingDialog').then(module => ({
      default: module.MeetingDialog
    })),
  MeetingPickerDialog: () =>
    import('./MeetingPickerDialog').then(module => ({
      default: module.MeetingPickerDialog
    })),
  MeetingEventDialog: () =>
    import('./MeetingEventDialog').then(module => ({
      default: module.MeetingEventDialog
    })),
  MeetingMessage: () =>
    import('./MeetingMessage').then(module => ({
      default: module.MeetingMessage
    })),
  RoomMeetings: () =>
    import('./RoomMeetings').then(module => ({
      default: module.RoomMeetings
    })),
  RoomMeetingsView: () =>
    import('./RoomMeetings').then(module => ({
      default: module.RoomMeetingsView
    })),
  TaskDialog: () =>
    import('./TaskDialog').then(module => ({ default: module.TaskDialog })),
  SpaceLanding: () =>
    import('./SpaceLanding').then(module => ({
      default: module.SpaceLanding
    })),
  CreatePage: () =>
    import('./CreatePage').then(module => ({ default: module.CreatePage })),
  CreateRoomScreen: () =>
    import('./CreateRoomScreen').then(module => ({
      default: module.CreateRoomScreen
    })),
  CreateRoomView: () =>
    import('./CreateRoomScreen').then(module => ({
      default: module.CreateRoomView
    })),
  RoomPdfViewer: () =>
    import('./RoomPdfViewer').then(module => ({
      default: module.RoomPdfViewer
    })),
  RoomImageViewer: () =>
    import('./RoomImageViewer').then(module => ({
      default: module.RoomImageViewer
    })),
  ScheduledMessagesView: () =>
    import('./ScheduledMessagesView').then(module => ({
      default: module.ScheduledMessagesView
    })),
  RoomEditPanel: () =>
    import('./RoomEditPanel').then(module => ({
      default: module.RoomEditPanel
    })),
  FolderPage: () =>
    import('./FolderPage').then(module => ({ default: module.FolderPage })),
  EmojiPickerPanel: () =>
    import('./EmojiPickerPanel').then(module => ({
      default: module.EmojiPickerPanel
    })),
  AssistantPanel: () =>
    import('./AssistantPanel').then(module => ({
      default: module.AssistantPanel
    })),
  StatusDialog: () =>
    import('./StatusDialog').then(module => ({
      default: module.StatusDialog
    })),
  ForumView: () =>
    import('./forum/ForumView').then(module => ({
      default: module.ForumView
    })),
  ForumPostPane: () =>
    import('./forum/ForumPostPane').then(module => ({
      default: module.ForumPostPane
    })),
  PublicRoomsDialog: () =>
    import('./PublicRoomsDialog').then(module => ({
      default: module.PublicRoomsDialog
    })),
  RoomNotificationPrefsDialog: () =>
    import('./RoomNotificationPrefsDialog').then(module => ({
      default: module.RoomNotificationPrefsDialog
    })),
  InviteDialog: () =>
    import('./InviteDialog').then(module => ({
      default: module.InviteDialog
    })),
  NewContactDialog: () =>
    import('./NewContactDialog').then(module => ({
      default: module.NewContactDialog
    })),
  EditContactDialog: () =>
    import('./EditContactDialog').then(module => ({
      default: module.EditContactDialog
    }))
}

export function onLoadFailed(error: unknown): void {
  reportError(error)
  requestVersionCheck()
}

export function orLoadFailed<P extends object>(
  load: () => Promise<{ default: ComponentType<P> }>,
  Frame: ComponentType<{ children?: ReactNode }> = Fragment
): () => Promise<{ default: ComponentType<P> }> {
  return () =>
    load().catch((error: unknown) => {
      onLoadFailed(error)
      return {
        default: (({ onClose }: { onClose?: () => void }) => (
          <Frame>
            <PanelLoadFailed onClose={onClose} />
          </Frame>
        )) as ComponentType<P>
      }
    })
}

type Loader<P extends object> = () => Promise<{ default: ComponentType<P> }>

const loadedComponents = new WeakMap<object, ComponentType<never>>()

function remember<P extends object>(load: Loader<P>): Loader<P> {
  return () =>
    load().then(module => {
      loadedComponents.set(load, module.default as ComponentType<never>)
      return module
    })
}

function panel<P extends object>(
  load: Loader<P>,
  Frame: ComponentType<{ children?: ReactNode }> = Fragment
): (props: P) => ReactElement {
  const Lazy = lazy(orLoadFailed(remember(load), Frame))
  return function Panel(props: P): ReactElement {
    const [Loaded] = useState(
      () => loadedComponents.get(load) as ComponentType<P> | undefined
    )
    return (
      <Suspense fallback={<Frame />}>
        {Loaded ? (
          <Loaded {...props} />
        ) : (
          <Lazy {...(props as ComponentProps<typeof Lazy>)} />
        )}
      </Suspense>
    )
  }
}

export const CallView = panel(loaders.CallView)
export const PollDialog = panel(loaders.PollDialog)
export const MeetingDialog = panel(loaders.MeetingDialog)
export const MeetingPickerDialog = panel(loaders.MeetingPickerDialog)
export const MeetingEventDialog = panel(loaders.MeetingEventDialog)
export const MeetingMessage = panel(loaders.MeetingMessage)
export const RoomMeetings = panel(loaders.RoomMeetings)
export const RoomMeetingsView = panel(loaders.RoomMeetingsView)
export const TaskDialog = panel(loaders.TaskDialog)
export const SpaceLanding = panel(loaders.SpaceLanding)
export const CreatePage = panel(loaders.CreatePage)
export const CreateRoomScreen = panel(loaders.CreateRoomScreen)
export const CreateRoomView = panel(loaders.CreateRoomView)
export const RoomPdfViewer = panel(loaders.RoomPdfViewer)
export const RoomImageViewer = panel(loaders.RoomImageViewer)
export const ScheduledMessagesView = panel(loaders.ScheduledMessagesView)
export const RoomEditPanel = panel(loaders.RoomEditPanel)
export const FolderPage = panel(loaders.FolderPage)
export const AssistantPanel = panel(loaders.AssistantPanel)
export const StatusDialog = panel(loaders.StatusDialog)
export const PublicRoomsDialog = panel(loaders.PublicRoomsDialog)
export const RoomNotificationPrefsDialog = panel(
  loaders.RoomNotificationPrefsDialog
)
export const InviteDialog = panel(loaders.InviteDialog)
export const NewContactDialog = panel(loaders.NewContactDialog)
export const EditContactDialog = panel(loaders.EditContactDialog)
export const ForumView = panel(loaders.ForumView, ForumSkeleton)
export const ForumPostPane = panel(loaders.ForumPostPane, ForumSkeleton)
export const EmojiPickerPanel = panel(
  loaders.EmojiPickerPanel,
  PickerPlaceholder
)

export const FloatingCall = panel<object>(() =>
  import('./calls/FloatingCall').then(module => ({
    default: module.FloatingCall
  }))
)
export const PipCall = panel<object>(() =>
  import('./calls/PipCall').then(module => ({ default: module.PipCall }))
)

export const TaskCardOf = panel<{ link: TaskLink }>(() =>
  import('./TaskCardOf').then(module => ({ default: module.TaskCardOf }))
)

export const DriveFileCardOf = panel<{ link: DriveShareLink }>(() =>
  import('./DriveFileCardOf').then(module => ({
    default: module.DriveFileCardOf
  }))
)

const loadIntentsPage: Loader<object> = () =>
  import('./IntentsPage').then(module => ({ default: module.IntentsPage }))
export const IntentsPage = panel(loadIntentsPage)

// Loaded before the session is ready, the panel mounts with no Suspense
// fallback: a fallback would hold the reveal back by React's 300 ms throttle.
export function preloadIntentsPage(): void {
  void remember(loadIntentsPage)().catch(() => null)
}

export const AddAccountDialog = panel<
  ComponentProps<typeof AddAccountDialogType>
>(() =>
  import('./AddAccountDialog').then(module => ({
    default: module.AddAccountDialog
  }))
)

const TeamsSections = panel<object>(() =>
  import('./SectionsMenu').then(module => ({ default: module.SectionsMenu }))
)
export function SectionsMenu(): ReactElement | null {
  return isTeamsTab() ? <TeamsSections /> : null
}

const savesData = (): boolean =>
  (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
    ?.saveData === true

export function prefetchPanels(lang?: string): () => void {
  if (savesData()) return () => undefined
  const run = (): void => {
    for (const load of Object.values(loaders) as Loader<object>[])
      void remember(load)().catch(() => null)
    if (lang) void loadEmojiCatalog(lang).catch(() => null)
  }
  if (typeof requestIdleCallback !== 'function') {
    const timer = setTimeout(run, 2000)
    return () => {
      clearTimeout(timer)
    }
  }
  const handle = requestIdleCallback(run, { timeout: 5000 })
  return () => {
    cancelIdleCallback(handle)
  }
}

const LazySelectionBar = lazy(
  orLoadFailed<ComponentProps<typeof MessageSelectionBarType>>(() =>
    import('./MessageSelectionBar').then(module => ({
      default: module.MessageSelectionBar
    }))
  )
)
export function MessageSelectionBar({
  fallback = null,
  ids,
  ...props
}: Omit<ComponentProps<typeof MessageSelectionBarType>, 'ids'> & {
  ids: ReadonlySet<string> | null | undefined
  fallback?: ReactNode
}): ReactElement | null {
  if (!ids) return <>{fallback}</>
  return (
    <Suspense fallback={fallback}>
      <LazySelectionBar ids={ids} {...props} />
    </Suspense>
  )
}
