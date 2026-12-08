import { Fragment, type ReactNode } from 'react'
import { nextStep, type NextStep } from '../lib/lectureStep'
import type { CourseOverview, LectureStatus, StudyKind } from '../types'
import { DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator } from './ui/dropdown-menu'
import { MoreMenu } from './MoreMenu'

export const STUDY_KINDS: Record<StudyKind, { menu: string; item: string }> = {
  recall: { menu: 'Recall questions', item: 'recall question' },
  exercises: { menu: 'Exercises', item: 'exercise' },
  flashcards: { menu: 'Flashcards', item: 'flashcard' },
}

const NOTES: Record<LectureStatus['notes'], string> = {
  none: 'No notes',
  draft: 'Draft to review',
  approved: 'Approved',
  own: 'Your notes',
}

const STEPS: Record<NextStep, string> = {
  process: 'Process',
  reviewNotes: 'Review draft',
  reviewConcepts: 'Review concepts',
  reviewItems: 'Review items',
}

type Lecture = CourseOverview['lectures'][number]

interface LectureTableProps {
  lectures: Lecture[]
  statuses: LectureStatus[]
  ai: boolean
  processing: boolean
  generating: boolean
  onOpen: (lecture: Lecture) => void
  onStep: (lecture: Lecture, step: NextStep) => void
  onAttach: (lecture: Lecture) => void
  onCopyLesson: (lecture: Lecture) => void
  onPasteLesson: (lecture: Lecture) => void
  onExtract: (lecture: Lecture) => void
  onProcess: (lecture: Lecture) => void
  onGenerate: (lecture: Lecture, kind: StudyKind) => void
  /** Confirmation or progress shown under a lecture's row. */
  below: (lecture: Lecture) => ReactNode
}

export function LectureTable(props: LectureTableProps) {
  const { lectures, statuses, ai, processing, generating } = props
  return (
    <table className="course-table">
      <thead>
        <tr>
          <th>#</th>
          <th className="course-table-title">Lecture</th>
          <th>Notes</th>
          <th>Concepts</th>
          <th>Items</th>
          <th>
            <span className="sr-only">Next step</span>
          </th>
          <th>
            <span className="sr-only">Actions</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {lectures.map((lecture) => {
          const status = statuses.find((s) => s.path === lecture.path)
          const step = status ? nextStep(status) : null
          const extra = props.below(lecture)
          return (
            <Fragment key={lecture.path}>
              <tr>
                <td className="course-number">{lecture.number}</td>
                <td className="course-table-title">
                  <button className="course-lecture" onClick={() => props.onOpen(lecture)}>
                    {lecture.title}
                  </button>
                  {lecture.materials.length > 0 && (
                    <ul className="course-materials" aria-label={`Materials of ${lecture.title}`}>
                      {lecture.materials.map((name) => (
                        <li key={name}>{name}</li>
                      ))}
                    </ul>
                  )}
                </td>
                <td>{status && <span className="course-state" data-state={status.notes}>{NOTES[status.notes]}</span>}</td>
                <td className="course-number">{status?.concepts}</td>
                <td className="course-number">{status?.items}</td>
                <td>
                  {step && (
                    <button
                      className="course-step"
                      disabled={step === 'process' && (!ai || processing)}
                      title={step === 'process' && !ai ? 'Turn on AI for this course to process lectures' : undefined}
                      onClick={() => props.onStep(lecture, step)}
                    >
                      {STEPS[step]}
                    </button>
                  )}
                </td>
                <td>
                  <MoreMenu label={`More actions for ${lecture.title}`}>
                    <DropdownMenuItem onSelect={() => props.onAttach(lecture)}>Attach files</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => props.onExtract(lecture)}>Extract concepts</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => props.onCopyLesson(lecture)}>Copy lesson prompt</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => props.onPasteLesson(lecture)}>Paste lesson result</DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem disabled={!ai || processing} onSelect={() => props.onProcess(lecture)}>
                      Process lecture
                    </DropdownMenuItem>
                    {Object.entries(STUDY_KINDS).map(([kind, { menu }]) => (
                      <DropdownMenuItem
                        key={kind}
                        disabled={!ai || generating}
                        onSelect={() => props.onGenerate(lecture, kind as StudyKind)}
                      >
                        Generate {menu.toLowerCase()}
                      </DropdownMenuItem>
                    ))}
                    {!ai && <DropdownMenuLabel>Turn on AI to process and generate</DropdownMenuLabel>}
                  </MoreMenu>
                </td>
              </tr>
              {extra && (
                <tr>
                  <td />
                  <td colSpan={6}>{extra}</td>
                </tr>
              )}
            </Fragment>
          )
        })}
      </tbody>
    </table>
  )
}
