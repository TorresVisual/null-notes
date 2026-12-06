import { create } from 'zustand'
import { listen } from '@tauri-apps/api/event'
import { api } from '../lib/tauri'
import { failure } from '../lib/failure'
import type { LectureOutcome, LectureProgress, LectureStep } from '../types'

export const STEP_NAMES: Record<LectureStep, string> = { draft: 'Drafting notes', check: 'Checking against slides', concepts: 'Extracting concepts' }

export interface Said {
  kind: 'step' | 'thinking' | 'message' | 'output'
  text: string
}

export interface LectureRun {
  path: string
  startedAt: number
  endedAt: number | null
  step: LectureStep | null
  costUsd: number
  log: Said[]
  result: string | null
  error: string | null
}

// ponytail: only the tail of each block is kept on screen; the full draft ends up in the note.
const KEEP = 20_000

function append(log: Said[], { kind, text }: Said): Said[] {
  const last = log[log.length - 1]
  if (last?.kind !== kind || kind === 'step') return [...log, { kind, text }]
  return [...log.slice(0, -1), { kind, text: (last.text + text).slice(-KEEP) }]
}

function describe({ stop, flags }: LectureOutcome) {
  if (stop === 'cancelled') return 'Stopped. What was produced is kept as a draft.'
  const found = flags.length ? `, ${flags.length} flag${flags.length === 1 ? '' : 's'} to look at` : ''
  return `Done${found}. Review the draft before the next step.`
}

interface LectureRunStore {
  /** The running or last finished run. Lives here so it outlasts the courses view. */
  run: LectureRun | null
  start: (workspace: string, path: string) => Promise<LectureOutcome | null>
  dismiss: () => void
}

export const useLectureRunStore = create<LectureRunStore>((set) => ({
  run: null,
  dismiss: () => set({ run: null }),
  start: async (workspace, path) => {
    set({ run: { path, startedAt: Date.now(), endedAt: null, step: null, costUsd: 0, log: [], result: null, error: null } })
    const update = (change: (run: LectureRun) => Partial<LectureRun>) =>
      set(({ run }) => (run?.path === path ? { run: { ...run, ...change(run) } } : {}))
    const off: (() => void)[] = []
    try {
      off.push(
        await listen<{ path: string; event: LectureProgress }>('lecture-process', ({ payload }) => {
          if (payload.path !== path) return
          const { step, costUsd } = payload.event
          update((run) => ({ step, costUsd, log: run.step === step ? run.log : append(run.log, { kind: 'step', text: STEP_NAMES[step] }) }))
        }),
        await listen<Said & { path: string }>('lecture-output', ({ payload }) => {
          if (payload.path === path) update((run) => ({ log: append(run.log, payload) }))
        }),
      )
      const outcome = await api.course.processLecture(workspace, path)
      update(() => ({ endedAt: Date.now(), costUsd: outcome.costUsd, result: describe(outcome) }))
      return outcome
    } catch (err) {
      update(() => ({ endedAt: Date.now(), error: failure('process the lecture', err) }))
      return null
    } finally {
      off.forEach((stop) => stop())
    }
  },
}))
