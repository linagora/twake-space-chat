import { type ReactElement, type ReactNode } from 'react'

import { Copy, Download, Pin, Share, Trash } from '@linagora/twake-icons'

import { type Message } from '@/domain/message'
import { BarButton } from '@/ds/SelectionBar/BarButton'
import { SelectionBar } from '@/ds/SelectionBar/SelectionBar'
import { SelectionHeader } from '@/ds/SelectionBar/SelectionHeader'

import { ConfirmDialog } from './ConfirmDialog'
import {
  ForwardDialog,
  notifyMessage,
  notifyMessageFailed
} from './MessageDialogs'
import { useI18n } from './useI18n'
import { useMessageSelection } from './useMessageSelection'

type Selection = ReturnType<typeof useMessageSelection>

function SelectionActions({
  selection,
  isInHeader
}: {
  selection: Selection
  isInHeader: boolean
}): ReactElement {
  const { t } = useI18n()
  const { count, chosen, files, deletable, unpin, canPin } = selection
  const actions = [
    {
      id: 'forward',
      label: t('chat.forward'),
      icon: Share,
      disabled: count === 0 || chosen.some(message => message.poll),
      onClick: () => {
        selection.setDialog('forward')
      }
    },
    {
      id: 'download',
      shown: files.length > 0,
      label: t('chat.downloadSelected'),
      icon: Download,
      onClick: () => void selection.download()
    },
    {
      id: 'copy',
      label: t('chat.copySelected'),
      icon: Copy,
      disabled: count === 0,
      onClick: () => void selection.copy()
    },
    {
      id: 'pin',
      shown: canPin,
      label: unpin ? t('chat.unpin') : t('chat.pin'),
      icon: Pin,
      disabled: count === 0,
      onClick: () => void selection.pin()
    },
    {
      id: 'delete',
      label: t('chat.delete'),
      icon: Trash,
      color: isInHeader ? ('error' as const) : ('inherit' as const),
      disabled: deletable.length === 0,
      onClick: () => {
        selection.setDialog('delete')
      }
    }
  ]
  return (
    <>
      {actions
        .filter(action => action.shown !== false)
        .map(({ id, shown: _shown, ...action }) => (
          <BarButton
            key={id}
            isInHeader={isInHeader}
            data-testid={`bulk-${id}`}
            {...action}
          />
        ))}
    </>
  )
}

function SelectionDialogs({
  roomId,
  selection,
  onDone
}: {
  roomId: string
  selection: Selection
  onDone: () => void
}): ReactElement {
  const { t } = useI18n()
  const { dialog, setDialog, chosen, deletable, track } = selection
  return (
    <>
      {dialog === 'forward' ? (
        <ForwardDialog
          roomId={roomId}
          messages={chosen}
          onClose={() => {
            setDialog(null)
          }}
          onDone={text => {
            track('forward')
            notifyMessage(text)
            onDone()
          }}
          onFailed={problem => {
            track('forward')
            notifyMessageFailed(problem)
            onDone()
          }}
        />
      ) : null}
      <ConfirmDialog
        data-testid="delete-messages-confirm"
        open={dialog === 'delete'}
        title={t('chat.bulkDeleteTitle', { smart_count: deletable.length })}
        text={t(
          deletable.some(message => !message.isOwn)
            ? 'chat.bulkDeleteOthersText'
            : 'chat.bulkDeleteText'
        )}
        confirmLabel={t('chat.delete')}
        onClose={() => {
          setDialog(null)
        }}
        onConfirm={() => {
          void selection.remove()
        }}
      />
    </>
  )
}

export function MessageSelectionBar({
  roomId,
  messages,
  ids,
  onDone,
  inHeader
}: {
  roomId: string
  messages: readonly Message[]
  ids: ReadonlySet<string>
  onDone: () => void
  inHeader?: { isFramed: boolean }
}): ReactElement {
  const { t } = useI18n()
  const selection = useMessageSelection({ roomId, messages, ids, onDone })
  const { count, areFiles } = selection
  const actions: ReactNode = (
    <SelectionActions
      selection={selection}
      isInHeader={inHeader !== undefined}
    />
  )
  const shared = {
    barRef: selection.bar,
    label: t('chat.selectionActions'),
    'data-testid': 'message-selection-bar',
    count: t(areFiles ? 'chat.selectedFiles' : 'chat.selectedMessages', {
      smart_count: count
    }),
    closeLabel: t('common.close'),
    onClose: onDone,
    children: actions
  }

  return (
    <>
      {inHeader ? (
        <SelectionHeader {...shared} isFloating={inHeader.isFramed} />
      ) : (
        <SelectionBar {...shared} />
      )}
      <SelectionDialogs roomId={roomId} selection={selection} onDone={onDone} />
    </>
  )
}
