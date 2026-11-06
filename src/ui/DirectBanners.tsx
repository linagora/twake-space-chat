import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryResult
} from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import { Hand, Icon, PersonAdd } from '@linagora/twake-icons'
import { Button, Typography, Snackbar } from '@linagora/twake-mui'

import { type Contact } from '@/domain/contact'
import { MAX_NAME_LENGTH } from '@/domain/text'
import { type BannerItem } from '@/ds/BannerStack/BannerStack'
import { Stack } from '@/ds/Stack/Stack'

import { ConfirmDialog } from './ConfirmDialog'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { addressBookQuery, refreshAccount } from './queries'
import { useI18n } from './useI18n'

/**
 * Whether the person is offered to the contacts: in a direct message the
 * banner fits, not dismissed, with ToM able to add, and only once the
 * address book is read without them (no banner flashing for a contact).
 */
function isOffered({
  isOn,
  isClosed,
  canAdd,
  book,
  userId
}: {
  isOn: boolean
  isClosed: boolean
  canAdd: boolean
  book: UseQueryResult<readonly Contact[]>
  userId: string
}): boolean {
  return (
    isOn &&
    !isClosed &&
    canAdd &&
    book.isSuccess &&
    !book.data.some(contact => contact.userId === userId && contact.contactId)
  )
}

/**
 * The press that adds the person to the address book of ToM, and what came
 * of it: `problem` when it failed, `isAdded` for the toast once done. A
 * TanStack Query mutation; the book is read again after a success.
 * Used by useAddContactBanner.
 */
function useAddContact(
  userId: string,
  name: string
): {
  addNow: () => void
  isPending: boolean
  problem: string | null
  setProblem: (problem: string | null) => void
  isAdded: boolean
  setIsAdded: (isAdded: boolean) => void
} {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const [problem, setProblem] = useState<string | null>(null)
  const [isAdded, setIsAdded] = useState(false)
  const add = useMutation({
    mutationFn: () =>
      // Their Matrix name may be longer than a name typed here (D351)
      app.contacts.addContact?.(
        { userId, displayName: name.trim().slice(0, MAX_NAME_LENGTH) },
        'pointer'
      ) ?? Promise.resolve(null),
    onSuccess: result => {
      if (result?.ok === false) {
        setProblem(
          t('chat.actionFailed', { reason: describeError(t, result.error) })
        )
      } else {
        if (result) setIsAdded(true)
        void queryClient.invalidateQueries({
          queryKey: addressBookQuery(app, accountKey).queryKey
        })
      }
    }
  })
  const addNow = (): void => {
    setProblem(null)
    add.mutate()
  }
  return {
    addNow,
    isPending: add.isPending,
    problem,
    setProblem,
    isAdded,
    setIsAdded
  }
}

/**
 * Under the header of a direct message with someone who is not in the
 * contacts of the user (ToM): a press adds them (D186). The last notice of
 * the bar under the header (D356); on a phone, where the bars would pile up,
 * an item of the « … » of the header instead (D586), never both. The toast
 * that says it is done, or on a phone that it failed, renders on its own.
 * Used by ChatPane, which hands `menuAction` to RoomHeaderMenu.
 */
export function useAddContactBanner({
  isOn,
  isInMenu,
  userId,
  name
}: {
  /** False outside a direct message the banner fits. */
  isOn: boolean
  /** On a phone: the « … » of the header holds it, no banner (D586). */
  isInMenu: boolean
  userId: string
  name: string
}): {
  item: BannerItem | null
  menuAction: { label: string; onClick: () => void } | null
  toast: ReactElement
} {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  // Read in a direct message only, as when the banner was its own component
  const book = useQuery({ ...addressBookQuery(app, accountKey), enabled: isOn })
  const [isClosed, setIsClosed] = useState(false)
  const { addNow, isPending, problem, setProblem, isAdded, setIsAdded } =
    useAddContact(userId, name)
  // The banner goes once the person is in the book: a toast says so
  const toast = (
    <>
      <Snackbar
        open={isAdded}
        autoHideDuration={4000}
        message={t('profile.contactAdded', { name })}
        data-testid="contact-added"
        onClose={() => {
          setIsAdded(false)
        }}
      />
      {/* A menu item has no room for an error: a toast says it, until
          closed (WCAG 2.2.1) */}
      <Snackbar
        open={isInMenu && problem !== null}
        message={problem}
        data-testid="add-contact-problem"
        onClose={() => {
          setProblem(null)
        }}
      />
    </>
  )
  const label = t('header.addToContacts', { name })
  const canAdd = app.contacts.addContact !== null
  if (!isOffered({ isOn, isClosed, canAdd, book, userId })) {
    return { item: null, menuAction: null, toast }
  }
  if (isInMenu)
    return { item: null, menuAction: { label, onClick: addNow }, toast }
  return {
    toast,
    menuAction: null,
    item: {
      key: 'add-contact',
      priority: 3,
      'data-testid': 'add-contact-banner',
      onClose: () => {
        setIsClosed(true)
      },
      content: (
        <>
          <Button
            size="small"
            startIcon={<Icon icon={PersonAdd} />}
            data-testid="add-contact"
            disabled={isPending}
            onClick={addNow}
          >
            {label}
          </Button>
          {problem ? (
            <Typography variant="caption" role="alert" component="p">
              {problem}
            </Typography>
          ) : null}
        </>
      )
    }
  }
}

/** In place of the composer: the other person is blocked (D186). */
export function UnblockBar({
  userId,
  name
}: {
  userId: string
  name: string
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const [isAsking, setIsAsking] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  return (
    <Stack align="center" paddingX={3} paddingY={1.5} data-testid="unblock-bar">
      <Button
        variant="contained"
        startIcon={<Icon icon={Hand} />}
        data-testid="unblock-user"
        onClick={() => {
          setIsAsking(true)
        }}
      >
        {t('header.unblockUser')}
      </Button>
      {problem ? (
        <Typography variant="caption" role="alert" color="error">
          {problem}
        </Typography>
      ) : null}
      <ConfirmDialog
        open={isAsking}
        title={t('header.unblockTitle', { name })}
        text={t('header.unblockText')}
        confirmLabel={t('header.unblock')}
        confirmColor="primary"
        onClose={() => {
          setIsAsking(false)
        }}
        onConfirm={() => {
          void app.members
            .ignorePerson(userId, false, 'pointer')
            .then(result => {
              if (result.ok) void refreshAccount(queryClient, accountKey)
              else {
                setProblem(
                  t('chat.actionFailed', {
                    reason: describeError(t, result.error)
                  })
                )
              }
              return result
            })
        }}
      />
    </Stack>
  )
}

/**
 * In place of the composer: the other person left the direct message, as
 * Synapse makes a deactivated account do (D186).
 */
export function UnavailableNotice(): ReactElement {
  const { t } = useI18n()
  return (
    <Stack
      align="center"
      paddingX={3}
      paddingY={2}
      data-testid="user-unavailable"
    >
      <Typography variant="subtitle2">{t('header.unavailable')}</Typography>
      <Typography variant="body2" color="text.secondary">
        {t('header.disabled')}
      </Typography>
    </Stack>
  )
}
