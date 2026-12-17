import { computeThreadTitle } from './thread'

export interface TaskDraft {
  title: string
  description: string
}

export interface CreatedTask {
  id: string
  key: string
  title: string
  url: string
}

const PUNCTUATION = /[!-/:-@[-`{-~]/g

const DESCRIPTION_MAX_LENGTH = 50_000

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

function fitQuote(quote: string, room: number): string {
  if (quote.length <= room) return quote
  const end = segmenter.segment(quote).containing(room - 1)?.index
  return `${quote.slice(0, end).replace(/\n$/, '')}…`
}

const plainLine = (name: string): string =>
  name.replace(/\s+/g, ' ').trim().replace(PUNCTUATION, '\\$&')

export function taskDraftOf(message: {
  text: string
  author: string
  roomName: string
  link: string
}): TaskDraft {
  const quote = message.text
    .split(/\r\n|\r|\n/)
    .map(line => `> ${line}`)
    .join('\n')
  const from = `${plainLine(message.author)} · ${plainLine(message.roomName)}`
  const ending = `\n\n${from}\n\n<${message.link}>`
  return {
    title: computeThreadTitle(message.text),
    description: `${fitQuote(quote, DESCRIPTION_MAX_LENGTH - ending.length)}${ending}`
  }
}

export function readCreatedTask(result: unknown): CreatedTask | null {
  if (typeof result !== 'object' || result === null) return null
  const { id, key, title, url } = result as Record<string, unknown>
  return typeof id === 'string' &&
    typeof key === 'string' &&
    typeof title === 'string' &&
    typeof url === 'string'
    ? { id, key, title, url }
    : null
}

export function newTaskUrl(tasksUrl: string): string {
  return `${tasksUrl}/?new=task`
}

export function taskLinkOf(url: string, tasksUrl: string): string | null {
  try {
    const link = new URL(url, tasksUrl)
    return /^https?:$/.test(link.protocol) &&
      link.origin === new URL(tasksUrl).origin
      ? link.href
      : null
  } catch {
    return null
  }
}

export interface TaskLink {
  boardId: string
  key: string
  href: string
}

const MAX_TASK_CARDS = 3

const WEB_LINK = /https?:\/\/[^\s<>()]+/g
const TRAILING_PUNCTUATION = /[.,;:!?'"\]]+$/

function taskOfLink(href: string, tasksUrl: string): TaskLink | null {
  try {
    const url = new URL(href)
    const board = /^\/boards\/([^/]+)$/.exec(url.pathname)?.[1]
    const key = url.searchParams.get('task')
    return url.origin === new URL(tasksUrl).origin && board && key
      ? { boardId: decodeURIComponent(board), key, href }
      : null
  } catch {
    return null
  }
}

export function taskLinksOf(text: string, tasksUrl: string): TaskLink[] {
  if (!tasksUrl) return []
  const seen = new Set<string>()
  const found: TaskLink[] = []
  for (const [written] of text.matchAll(WEB_LINK)) {
    const link = taskOfLink(written.replace(TRAILING_PUNCTUATION, ''), tasksUrl)
    if (link && !seen.has(`${link.boardId}/${link.key}`)) {
      seen.add(`${link.boardId}/${link.key}`)
      found.push(link)
    }
  }
  return found.slice(0, MAX_TASK_CARDS)
}
