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

import { type DriveShareLink } from '@/domain/driveShare'
import { type TaskLink } from '@/domain/task'
import { PickerPlaceholder } from '@/ds/EmojiPicker/PickerPlaceholder'

import { type MessageSelectionBar as MessageSelectionBarType } from './MessageSelectionBar'
import { PanelLoadFailed } from './PanelLoadFailed'
import { loadEmojiCatalog } from './emojis'
import { ForumSkeleton } from './forum/ForumSkeleton'

// What a room does not need to show itself: each has its own chunk, loaded at
// its first use and fetched on idle after the first paint (`prefetchPanels`),
// so that the first use does not wait on the network (D534). Only these
// wrappers may import them: any other import brings them back in the first page.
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
  AvatarImageViewer: () =>
    import('@/ds/ImageViewer/ImageViewer').then(module => ({
      default: module.ImageViewer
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
    }))
}

/**
 * A chunk that does not load (a tab older than the deployment, the network)
 * would take the whole page with it: nothing above catches it, and React drops
 * the tree. Only the load is caught: a panel that breaks once drawn is a bug.
 * A failed load is the usual sign of an older tab: the dialog of a new
 * version checks at once (`requestVersionCheck`, D594).
 */
export function orLoadFailed<P extends object>(
  load: () => Promise<{ default: ComponentType<P> }>,
  Frame: ComponentType<{ children?: ReactNode }> = Fragment
): () => Promise<{ default: ComponentType<P> }> {
  return () =>
    load().catch((error: unknown) => {
      reportError(error)
      requestVersionCheck()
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

// The components whose chunk loaded, by loader. A failed load never lands here.
const loadedComponents = new WeakMap<object, ComponentType<never>>()

// Same loader, and it notes the component once the chunk is there (prefetch
// and first use both go through it)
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
    // Chosen once per mounted panel, never at each render: `React.lazy`
    // suspends at its first render even when the module is loaded, and React
    // then holds the content ~300 ms behind the fallback. A chunk already
    // fetched (by `prefetchPanels`) is drawn directly. A panel open through
    // `Lazy` keeps `Lazy`, or it would remount and lose its state when the
    // prefetch ends.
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
export const AvatarImageViewer = panel(loaders.AvatarImageViewer)
export const ScheduledMessagesView = panel(loaders.ScheduledMessagesView)
export const RoomEditPanel = panel(loaders.RoomEditPanel)
export const FolderPage = panel(loaders.FolderPage)
export const AssistantPanel = panel(loaders.AssistantPanel)
export const StatusDialog = panel(loaders.StatusDialog)
export const ForumView = panel(loaders.ForumView, ForumSkeleton)
export const ForumPostPane = panel(loaders.ForumPostPane, ForumSkeleton)
export const EmojiPickerPanel = panel(
  loaders.EmojiPickerPanel,
  PickerPlaceholder
)

// The window of a call in the page (D571) and out of the tab (D618): mounted by
// FramedShell only during a call, and out of `loaders` so that nothing of them
// is fetched without one
export const FloatingCall = panel<object>(() =>
  import('./calls/FloatingCall').then(module => ({
    default: module.FloatingCall
  }))
)
export const PipCall = panel<object>(() =>
  import('./calls/PipCall').then(module => ({ default: module.PipCall }))
)

// The card of a task of Twake Tasks, fetched when a message links one
export const TaskCardOf = panel<{ link: TaskLink }>(() =>
  import('./TaskCardOf').then(module => ({ default: module.TaskCardOf }))
)

// The card of a share of Twake Drive, fetched when a message links one
export const DriveFileCardOf = panel<{ link: DriveShareLink }>(() =>
  import('./DriveFileCardOf').then(module => ({
    default: module.DriveFileCardOf
  }))
)

// The page of the intents Twake Mail frames (`/intents`): no room list, no
// Chat frame, so none of it is fetched for a normal page
export const IntentsPage = panel<object>(() =>
  import('./IntentsPage').then(module => ({ default: module.IntentsPage }))
)

// `navigator.connection` is Chromium only: Safari and Firefox have none, and
// prefetch as if the user had asked for nothing
const savesData = (): boolean =>
  (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
    ?.saveData === true

/**
 * Fetches ahead what a room opens later, so that its first use waits for
 * nothing (D534): the chunks of the panels, and the emoji names of `lang`.
 *
 * How it works: one `requestIdleCallback` (five seconds at most; a timer of
 * two seconds where the browser has none) imports every chunk of `loaders`
 * and calls `loadEmojiCatalog`, which keeps the catalogue it builds: the
 * picker then reads it from memory. A panel opened after its chunk arrived is
 * drawn at once, with no placeholder. A chunk that fails is fetched again at its
 * first use, and so are emoji names that failed: `loadEmojiCatalog` forgets a
 * failed fetch, the picker asks again when it opens.
 * Nothing is fetched for a user who asked the browser to save data.
 *
 * Used by: RoomsScreen, in an Effect.
 *
 * @param lang - the language of the app; none fetches no emoji names
 * @returns what cancels the fetch while it has not started
 */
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

// The ticked-messages header and bar: they start on a user act only (menu
// « Select »), so they stay out of the first page. `fallback` holds the place
// while the chunk loads and when nothing is ticked (the room header, so that
// nothing flashes).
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
  /** The ticked messages; none (or null) draws the fallback instead. */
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
