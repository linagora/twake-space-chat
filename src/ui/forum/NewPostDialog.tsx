import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useId, useState, type ReactElement } from 'react'

import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  TextField
} from '@linagora/twake-mui'

import { MAX_TITLE_LENGTH } from '@/application/useCases/forum'
import { type ForumKind } from '@/domain/forum'
import { ProfileChoices } from '@/ds/ProfileCard/ProfileCard'

import { ClosableDialogTitle } from '../ClosableDialogTitle'
import { useChatApp } from '../chatAppContext'
import { lengthHint } from '../lengthHint'
import { showToast } from '../toasts'
import { useI18n } from '../useI18n'
import { forumKeys } from './queries'

// The field to fill first. A ref callback written inline is a new function at
// each render, so React calls it again and the focus jumps back from
// Description to Title; this one is the same function for ever.
const focusOnMount = (input: HTMLInputElement | null): void => {
  input?.focus()
}

const KINDS: readonly ForumKind[] = ['bug', 'idea']

/**
 * The form of a new post: a title, a kind, a text. Sends it through the
 * `createPost` use case; a refusal keeps the form and the words and says so.
 * An Idea is the kind it starts on.
 * Used by: ForumView (« New post »).
 */
export function NewPostDialog({
  roomId,
  initialTitle,
  onClose
}: {
  roomId: string
  /** What was typed in the search when nothing close was found. */
  initialTitle: string
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const titleId = useId()
  const [title, setTitle] = useState(initialTitle)
  const [kind, setKind] = useState<ForumKind>('idea')
  const [text, setText] = useState('')
  const send = useMutation({
    mutationFn: async () => {
      const result = await app.forum.createPost(
        roomId,
        { title, kind, text },
        'pointer'
      )
      if (!result.ok) throw new Error(result.error)
    },
    onError: () => {
      showToast({ message: t('forum.postFailed'), isError: true })
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: forumKeys.posts(accountKey, roomId)
      })
      onClose()
    }
  })
  const isTooLong = title.trim().length > MAX_TITLE_LENGTH
  return (
    <Dialog
      open
      size="small"
      aria-labelledby={titleId}
      data-testid="forum-form"
      onClose={onClose}
    >
      <ClosableDialogTitle id={titleId} onClose={onClose}>
        {t('forum.newPost')}
      </ClosableDialogTitle>
      <DialogContent>
        <TextField
          fullWidth
          margin="normal"
          label={t('forum.form.title')}
          value={title}
          error={isTooLong}
          helperText={lengthHint(title, MAX_TITLE_LENGTH)}
          inputRef={focusOnMount}
          slotProps={{ htmlInput: { 'data-testid': 'forum-form-title' } }}
          onChange={event => {
            setTitle(event.target.value)
          }}
        />
        <ProfileChoices
          label={t('forum.form.kind')}
          value={kind}
          choices={KINDS.map(each => ({
            value: each,
            label: t(`forum.kind.${each}`),
            testId: `forum-form-kind-${each}`
          }))}
          onChange={next => {
            setKind(next === 'bug' ? 'bug' : 'idea')
          }}
        />
        <TextField
          fullWidth
          multiline
          minRows={3}
          margin="normal"
          label={t('forum.form.text')}
          value={text}
          slotProps={{ htmlInput: { 'data-testid': 'forum-form-text' } }}
          onChange={event => {
            setText(event.target.value)
          }}
        />
      </DialogContent>
      <DialogActions>
        <Button data-testid="forum-form-cancel" onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button
          variant="contained"
          data-testid="forum-form-submit"
          disabled={send.isPending || title.trim() === '' || isTooLong}
          onClick={() => {
            send.mutate()
          }}
        >
          {t('forum.form.submit')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
