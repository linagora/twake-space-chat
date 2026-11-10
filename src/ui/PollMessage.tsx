import { useQuery } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import { pressAnswer, type Poll } from '@/domain/poll'
import { type Result } from '@/domain/result'
import { PollCard } from '@/ds/PollCard/PollCard'

import { ConfirmDialog } from './ConfirmDialog'
import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { membersQuery } from './queries'
import { useI18n } from './useI18n'

/**
 * The poll of a message (D54): vote, results, end. The results show as
 * votes come, or once ended for a poll that hides them.
 */
export function PollMessage({
  roomId,
  messageId,
  poll,
  isSent
}: {
  roomId: string
  messageId: string
  poll: Poll
  /** A poll still on its way takes no vote yet. */
  isSent: boolean
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const [isEnding, setIsEnding] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const isEnded = poll.endedAt !== null
  const showsResults = poll.isDisclosed || isEnded
  // Who voted, with the results, unless the author asked for anonymous votes
  const showsVoters = showsResults && !poll.isAnonymous
  const { data: members = [] } = useQuery({
    ...membersQuery(app, accountKey, roomId),
    enabled: showsVoters && poll.totalVotes > 0
  })
  const personOf = (
    userId: string
  ): { name: string; avatarUrl: string | null } => {
    const member = members.find(entry => entry.userId === userId)
    return {
      name: member?.name ?? userId,
      avatarUrl: member?.avatarUrl ?? null
    }
  }
  const report = (result: Result<string>): void => {
    setProblem(
      result.ok
        ? null
        : t('poll.failed', { reason: describeError(t, result.error) })
    )
  }

  return (
    <>
      <PollCard
        question={poll.question}
        answers={poll.answers.map(answer => {
          const votes = poll.votes[answer.id] ?? 0
          return {
            id: answer.id,
            text: answer.text,
            isOwn: poll.ownAnswerIds.includes(answer.id),
            votesLabel: showsResults
              ? t('poll.votes', { smart_count: votes })
              : null,
            voters: showsVoters
              ? {
                  faces: (poll.voters[answer.id] ?? []).map(userId => {
                    const person = personOf(userId)
                    return (
                      <PersonAvatar
                        key={userId}
                        name={person.name}
                        mxcUrl={person.avatarUrl}
                        size={18}
                      />
                    )
                  }),
                  label: t('poll.voters', {
                    names: (poll.voters[answer.id] ?? [])
                      .map(userId => personOf(userId).name)
                      .join(', ')
                  })
                }
              : undefined,
            share:
              showsResults && poll.totalVotes > 0 ? votes / poll.totalVotes : 0
          }
        })}
        summary={[
          poll.maxSelections > 1 ? t('poll.severalAnswers') : null,
          showsResults
            ? t('poll.votes', { smart_count: poll.totalVotes })
            : t('poll.hiddenResults')
        ]
          .filter(Boolean)
          .join(' · ')}
        endedLabel={isEnded ? t('poll.ended') : null}
        isVotingClosed={
          isEnded || !poll.canVote || !isSent || app.messages.votePoll === null
        }
        note={!isEnded && !poll.canVote ? t('poll.cannotVote') : problem}
        onVote={answerId => {
          const answerIds = pressAnswer(poll, answerId)
          if (!answerIds) return
          void app.messages
            .votePoll?.(roomId, messageId, answerIds, 'pointer')
            .then(report)
        }}
        end={
          poll.canEnd && isSent && app.messages.endPoll
            ? {
                label: t('poll.end'),
                onClick: () => {
                  setIsEnding(true)
                }
              }
            : null
        }
      />
      {isEnding ? (
        <ConfirmDialog
          data-testid="end-poll-confirm"
          open
          title={t('poll.endTitle')}
          text={t('poll.endText')}
          confirmLabel={t('poll.end')}
          onConfirm={() => {
            void app.messages
              .endPoll?.(roomId, messageId, 'pointer')
              .then(report)
          }}
          onClose={() => {
            setIsEnding(false)
          }}
        />
      ) : null}
    </>
  )
}
