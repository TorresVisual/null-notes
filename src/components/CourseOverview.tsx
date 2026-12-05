import { useEffect, useState } from 'react'
import { Paperclip, Sparkles, X } from 'lucide-react'
import { open } from '@tauri-apps/plugin-dialog'
import { api } from '../lib/tauri'
import { failure } from '../lib/failure'
import { useWorkspaceStore } from '../store/workspace'
import type { CourseOverview as CourseSummary } from '../types'
import { ConceptReview } from './ConceptReview'
import { ItemReview } from './ItemReview'
import { Dialog, DialogContent, DialogTitle } from './ui/dialog'

interface CourseOverviewProps {
  onClose: () => void
}

export function CourseOverview({ onClose }: CourseOverviewProps) {
  const workspace = useWorkspaceStore((s) => s.path)
  const openTab = useWorkspaceStore((s) => s.openTab)
  const [courses, setCourses] = useState<CourseSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [reviewing, setReviewing] = useState<string | null>(null)
  const [reviewingItems, setReviewingItems] = useState<string | null>(null)

  useEffect(() => {
    if (!workspace) return
    api.course.list(workspace).then(setCourses, (err) => setError(failure('load the courses', err)))
  }, [workspace])

  async function attach(lecturePath: string) {
    if (!workspace) return
    try {
      const picked = await open({ multiple: true })
      if (!picked) return
      for (const file of Array.isArray(picked) ? picked : [picked]) {
        await api.course.attachMaterial(workspace, lecturePath, file)
      }
      setCourses(await api.course.list(workspace))
    } catch (err) {
      setError(failure('attach the files', err))
    }
  }

  async function extractConcepts(lecture: { path: string; title: string }, coursePath: string) {
    if (!workspace) return
    setError(null)
    setStatus(`Extracting concepts from ${lecture.title}…`)
    try {
      const report = await api.course.extractConcepts(workspace, lecture.path)
      setStatus(`${report.written} concept draft${report.written === 1 ? '' : 's'} written${report.kept ? `, ${report.kept} kept as they were` : ''}.`)
      setReviewing(coursePath)
    } catch (err) {
      setStatus(null)
      setError(failure('extract the concepts', err))
    }
  }

  function openLecture(path: string) {
    openTab(path)
    onClose()
  }

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="settings-panel course-overview" showCloseButton={false}>
        <div className="settings-panel-header">
          <DialogTitle asChild>
            <h2>Courses</h2>
          </DialogTitle>
          <button
            className="settings-panel-close"
            onClick={onClose}
            aria-label="Close courses"
            title="Close courses"
          >
            <X size={16} />
          </button>
        </div>

        <div className="settings-panel-body course-list">
          {error && <p className="template-empty-hint" role="alert">{error}</p>}
          {status && <p className="template-empty-hint" role="status">{status}</p>}
          {courses?.length === 0 && (
            <p className="template-empty-hint">
              No courses yet. A folder with a .course.json file is a course.
            </p>
          )}
          {courses?.map((course) => (
            <section key={course.path} className="course-section">
              <h3 className="course-name">{course.name}</h3>
              <div className="course-counts">
                <span>Pending drafts: 0</span>
                <span>Outdated: 0</span>
                <button className="trash-action" onClick={() => setReviewing(course.path)}>
                  Review concepts
                </button>
                <button className="trash-action" onClick={() => setReviewingItems(course.path)}>
                  Review items
                </button>
              </div>
              {course.lectures.map((lecture) => (
                <div key={lecture.path} className="course-lecture-row">
                  <button className="course-lecture" onClick={() => openLecture(lecture.path)}>
                    {lecture.number} · {lecture.title}
                  </button>
                  <button
                    className="settings-panel-close"
                    onClick={() => void attach(lecture.path)}
                    aria-label={`Attach files to ${lecture.title}`}
                    title="Attach files"
                  >
                    <Paperclip size={14} />
                  </button>
                  <button
                    className="settings-panel-close"
                    onClick={() => void extractConcepts(lecture, course.path)}
                    aria-label={`Extract concepts from ${lecture.title}`}
                    title="Extract concepts (approved notes only)"
                  >
                    <Sparkles size={14} />
                  </button>
                  {lecture.materials.length > 0 && (
                    <ul className="course-materials" aria-label={`Materials of ${lecture.title}`}>
                      {lecture.materials.map((name) => (
                        <li key={name}>{name}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </section>
          ))}
        </div>
        {reviewing && <ConceptReview coursePath={reviewing} onClose={() => setReviewing(null)} />}
        {reviewingItems && <ItemReview coursePath={reviewingItems} onClose={() => setReviewingItems(null)} />}
      </DialogContent>
    </Dialog>
  )
}
