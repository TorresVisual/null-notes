import { useEffect, useRef, useState } from 'react'
import { api } from '../lib/tauri'
import { STEP_NAMES, useLectureRunStore, type LectureRun, type Said } from '../store/lectureRun'

// The output arrives as pieces of JSON; this only makes its strings readable.
const shown = ({ kind, text }: Said) => (kind === 'output' ? text.replace(/\\n/g, '\n').replace(/\\"/g, '"') : text)

const clock = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`

export function LectureRunPanel({ run }: { run: LectureRun }) {
  const dismiss = useLectureRunStore((s) => s.dismiss)
  const running = run.endedAt === null
  const [now, setNow] = useState(Date.now)
  const log = useRef<HTMLDivElement>(null)
  const follow = useRef(true)

  useEffect(() => {
    if (!running) return
    const tick = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(tick)
  }, [running])

  useEffect(() => {
    if (follow.current && log.current) log.current.scrollTop = log.current.scrollHeight
  }, [run.log])

  const title = run.path.replace(/^.*[\\/]/, '').replace(/\.md$/, '')
  const step = running ? (run.step ? STEP_NAMES[run.step] : 'Starting') : run.error ? 'Failed' : 'Finished'
  const elapsed = clock(Math.max(0, (run.endedAt ?? now) - run.startedAt))

  return (
    <div className="course-run">
      <div className="course-run-head">
        <span>
          {title} · {step} · {elapsed}
          {run.costUsd ? ` · $${run.costUsd.toFixed(2)}` : ''}
        </span>
        {running ? (
          <button className="dialog-action" onClick={() => void api.course.cancelProcessLecture(run.path)}>
            Cancel
          </button>
        ) : (
          <button className="dialog-action" onClick={dismiss}>
            Dismiss
          </button>
        )}
      </div>
      {run.error && <p role="alert">{run.error}</p>}
      {run.result && <p role="status">{run.result}</p>}
      {run.log.length > 0 && (
        <div
          ref={log}
          className="course-run-log"
          tabIndex={0}
          aria-label="Model output"
          onScroll={(e) => {
            const el = e.currentTarget
            follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24
          }}
        >
          {run.log.map((said, i) => (
            <div key={i} data-kind={said.kind}>
              {shown(said)}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
