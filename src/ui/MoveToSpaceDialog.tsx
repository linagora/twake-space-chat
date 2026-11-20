import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useState, type ReactElement } from 'react'

import { Icon, Moveto } from '@linagora/twake-icons'
import { DialogContent } from '@linagora/twake-mui'

import { buildSpaceChoices, canMoveToSpace } from '@/domain/spaceChoices'
import { ListDialog } from '@/ds/ListDialog/ListDialog'
import { PanelAction, PanelSurface } from '@/ds/PanelCard/PanelCard'
import { SpaceTree, type SpaceTreeItem } from '@/ds/SpaceTree/SpaceTree'

import { ClosableDialogTitle } from './ClosableDialogTitle'
import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { permissionsQuery, refreshAccount, roomListQuery } from './queries'
import { showToast } from './toasts'
import { useI18n } from './useI18n'

/** Stands for « No space » in the tree: no real room id looks like this */
const NO_SPACE = '\u0000none'

/** What the dialog needs to draw: its rows */
interface MoveChoices {
  items: SpaceTreeItem[]
  /** Name of the space the room is in now, if any */
  parentName: string | undefined
}

/**
 * The ids of the spaces where the user may add a room, from one permissions
 * query per space (TanStack Query). Used by: useMoveChoices.
 */
function useAddableSpaceIds(spaceIds: string[]): Set<string> {
  const { app, accountKey } = useChatApp()
  const results = useQueries({
    queries: spaceIds.map(id => permissionsQuery(app, accountKey, id))
  })
  return new Set(spaceIds.filter((_, i) => results[i]?.data?.canAddChildren))
}

/**
 * The rows of the tree for the room, or null where it cannot move or has
 * nowhere to go. Reads the room list and the permissions with TanStack Query.
 * Used by: MoveToSpaceAction.
 */
function useMoveChoices(roomId: string): MoveChoices | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data: rooms = [] } = useQuery(roomListQuery(app, accountKey))
  const { data: permissions } = useQuery(
    permissionsQuery(app, accountKey, roomId)
  )
  const mayAdd = useAddableSpaceIds(
    rooms.filter(entry => entry.room.isSpace).map(entry => entry.room.id)
  )
  const room = rooms.find(entry => entry.room.id === roomId)?.room
  if (!room || !permissions || !canMoveToSpace(room, permissions)) return null
  const choices = buildSpaceChoices(
    rooms.map(entry => entry.room),
    { roomId, canAddChildren: id => mayAdd.has(id) }
  )
  const hasParent = room.parentSpaceIds.length > 0
  if (choices.length === 0 && !hasParent) return null
  return {
    parentName: rooms.find(entry => entry.room.id === room.parentSpaceIds[0])
      ?.room.name,
    items: [
      ...choices.map(choice => ({
        id: choice.room.id,
        name: choice.room.name,
        depth: choice.depth,
        isCurrent: choice.isCurrent,
        avatar: (
          <PersonAvatar
            name={choice.room.name}
            mxcUrl={choice.room.avatarUrl ?? null}
            size={28}
          />
        )
      })),
      {
        id: NO_SPACE,
        name: t('info.noSpace'),
        depth: 0,
        isCurrent: !hasParent,
        hasNoAvatar: true
      }
    ]
  }
}

/**
 * Moves the room on a pick (or out of its space with « No space »), then
 * refreshes the account and calls `onDone`; a failure shows a toast.
 * Used by: MoveToSpaceAction.
 */
function useMoveRoom(
  roomId: string,
  onDone: () => void
): { isMoving: boolean; move: (id: string) => Promise<void> } {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const [isMoving, setIsMoving] = useState(false)
  const move = async (id: string): Promise<void> => {
    setIsMoving(true)
    const result = await app.rooms.moveToSpace(
      roomId,
      id === NO_SPACE ? null : id,
      'pointer'
    )
    setIsMoving(false)
    if (!result.ok) {
      showToast({
        message: t('chat.actionFailed', {
          reason: describeError(t, result.error)
        }),
        isError: true
      })
      return
    }
    void refreshAccount(queryClient, accountKey)
    onDone()
  }
  return { isMoving, move }
}

/**
 * The dialog with the tree of spaces; one click on a row moves the room.
 * Used by: MoveToSpaceAction.
 */
function MoveToSpaceDialog({
  roomId,
  items,
  onClose
}: {
  roomId: string
  items: SpaceTreeItem[]
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const titleId = useId()
  const { isMoving, move } = useMoveRoom(roomId, onClose)
  return (
    <ListDialog
      open
      fullWidth
      size="small"
      aria-labelledby={titleId}
      data-testid="move-to-space-dialog"
      onClose={onClose}
    >
      <ClosableDialogTitle id={titleId} onClose={onClose}>
        {t('info.moveToSpace')}
      </ClosableDialogTitle>
      <DialogContent dividers>
        <SpaceTree
          items={items}
          label={t('info.moveToSpace')}
          disabled={isMoving}
          onPick={id => {
            void move(id)
          }}
        />
      </DialogContent>
    </ListDialog>
  )
}

/**
 * « Move to a Space » in « Edit » of a group or channel: a row that opens a
 * tree of the spaces and sub-spaces where the user may add a room; one click
 * moves the room there at once (or out of its space with « No space ») and
 * closes the tree. Shows nothing where the room cannot move, or has nowhere
 * to go. Used by: RoomEditPanel.
 */
export function MoveToSpaceAction({
  roomId
}: {
  roomId: string
}): ReactElement | null {
  const { t } = useI18n()
  const [isOpen, setIsOpen] = useState(false)
  const choices = useMoveChoices(roomId)
  if (!choices) return null
  return (
    <>
      <PanelSurface>
        <PanelAction
          data-testid="edit-room-move"
          icon={<Icon icon={Moveto} />}
          label={t('info.moveToSpace')}
          hint={choices.parentName}
          onClick={() => {
            setIsOpen(true)
          }}
        />
      </PanelSurface>
      {isOpen ? (
        <MoveToSpaceDialog
          roomId={roomId}
          items={choices.items}
          onClose={() => {
            setIsOpen(false)
          }}
        />
      ) : null}
    </>
  )
}
