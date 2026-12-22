import { readFileSync } from 'node:fs'
import { join } from 'node:path'

interface Job {
  name: string
  text: string
}

const jobsOf = (workflow: string): Job[] => {
  const parts = workflow
    .split(/^jobs:$/m)
    .slice(1)
    .join('')
    .split(/^ {2}([\w-]+):\s*$/m)
  const jobs: Job[] = []
  for (let i = 1; i < parts.length; i += 2)
    jobs.push({ name: parts[i] ?? '', text: parts[i + 1] ?? '' })
  return jobs
}

const condition = (job: Job): string =>
  /^ {4}if: (?:>-?\n)?([\s\S]*?)(?=^ {4}\S)/m.exec(job.text)?.[1] ?? ''

const runsOnPullRequest = (job: Job): boolean =>
  !/event_name\s*!=\s*'pull_request'/.test(condition(job))

const CHECKS = [
  'scripts/test-changed.sh',
  'npm run typecheck',
  'npm run knip',
  'lint',
  'npm run budget'
]

const pullRequestProblems = (workflow: string): string[] => {
  const jobs = jobsOf(workflow)
  const onPr = jobs.filter(runsOnPullRequest)
  const problems: string[] = []
  for (const job of onPr) {
    if (/^ {4}runs-on:.*linagora/m.test(job.text))
      problems.push(`${job.name} runs on a linagora runner on a pull request`)
    if (/^ {4}strategy:/m.test(job.text) && /^\s+matrix:/m.test(job.text))
      problems.push(`${job.name} uses a matrix on a pull request`)
  }
  if (onPr.length > 1)
    problems.push(
      `${String(onPr.length)} jobs run on a pull request: ${onPr.map(job => job.name).join(', ')}`
    )
  const check = jobs.find(job => job.name === 'check')
  if (!check) problems.push('the job check is gone')
  else
    for (const part of CHECKS)
      if (!check.text.includes(part))
        problems.push(`check no longer runs ${part}`)
  return problems
}

const checkJob = `  check:
    runs-on: ubuntu-latest
    steps:
      - run: scripts/test-changed.sh
      - run: npm run typecheck
      - run: npm run knip
      - run: scripts/lint-changed.sh
      - run: npm run budget
`

const imageJob = `  image:
    if: github.event_name != 'pull_request'
    runs-on: linagora
    steps:
      - run: docker build .
`

const workflowOf = (...jobs: string[]): string =>
  `name: CI\njobs:\n${jobs.join('\n')}`

describe('CI on a pull request (D965)', () => {
  it('accepts one GitHub-hosted check, and a linagora job kept off pull requests', () => {
    expect(pullRequestProblems(workflowOf(checkJob, imageJob))).toEqual([])
  })

  it('refuses a linagora runner on a pull request', () => {
    const shared = checkJob.replace('ubuntu-latest', 'linagora')

    expect(pullRequestProblems(workflowOf(shared))).toContain(
      'check runs on a linagora runner on a pull request'
    )
  })

  it('refuses a matrix on a pull request', () => {
    const sharded = checkJob.replace(
      '    steps:',
      '    strategy:\n      matrix:\n        shard: [1, 2]\n    steps:'
    )

    expect(pullRequestProblems(workflowOf(sharded))).toContain(
      'check uses a matrix on a pull request'
    )
  })

  it('refuses a second job on a pull request', () => {
    const second = 'type'.concat(
      'check:\n    runs-on: ubuntu-latest\n    steps: []\n'
    )

    expect(pullRequestProblems(workflowOf(checkJob, `  ${second}`))).toContain(
      '2 jobs run on a pull request: check, typecheck'
    )
  })

  it('refuses a workflow without the job check', () => {
    expect(pullRequestProblems(workflowOf(imageJob))).toContain(
      'the job check is gone'
    )
  })

  it('refuses a check that lost the unit tests', () => {
    const untested = checkJob.replace('scripts/test-changed.sh', 'true')

    expect(pullRequestProblems(workflowOf(untested))).toContain(
      'check no longer runs scripts/test-changed.sh'
    )
  })

  it('holds for the real ci.yml', () => {
    const real = readFileSync(
      join(__dirname, '../../.github/workflows/ci.yml'),
      'utf8'
    )

    expect(pullRequestProblems(real)).toEqual([])
  })
})
