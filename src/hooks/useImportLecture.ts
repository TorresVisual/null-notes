import { useCallback } from 'react'
import { api } from '../lib/tauri'
import { encodeSrc } from '../editor/extensions/NoteImage'
import { pagesToMarkdown, substituteImagePlaceholders } from '../components/ImportButton'
import { usePdfImport } from '../pdf/usePdfImport'
import { tagFences } from '../lib/courseCode'
import { useNotesStore } from '../store/notes'
import { showToast } from '../store/toast'
import { useWorkspaceStore } from '../store/workspace'
import { refreshTree } from './useWorkspace'

// A lecture note is made first (it carries `lecture: n`), then filled from the
// slides. A scan has no text to convert, so it falls back to page images.
export function useImportLecture() {
  const { pickPdf, importPages } = usePdfImport()

  return useCallback(async (course: string): Promise<string | null> => {
    const { path: workspace, expandFolder, openTab, addGitPendingPath } =
      useWorkspaceStore.getState()
    if (!workspace) return null
    const picked = (await pickPdf())?.[0]
    if (!picked) return null
    showToast(`Importing "${picked.title}"…`)
    try {
      const convertible = await api.pdf.hasTextLayer(picked.path)
      const converted = convertible ? await api.pdf.importMarkdown(picked.path, true, { workspace, path: course }) : null
      const note = await api.course.createLecture(workspace, course, picked.title)
      const head = await api.notes.open(workspace, note.path)
      const body = converted
        ? substituteImagePlaceholders(
            converted.markdown,
            await Promise.all(
              converted.images.map(async (img) => ({
                placeholder: img.placeholder,
                src: encodeSrc(await api.assets.write(note.path, img.mime, img.data)),
              })),
            ),
          )
        : pagesToMarkdown(await importPages(picked.path, note.path))
      const codeLanguage =
        useNotesStore.getState().courses.find((c) => c.path === course)?.codeLanguage ?? 'pseudocode'
      const tagged = tagFences(`${head}\n${body}\n`, codeLanguage)
      const flagged = converted?.flaggedSlides ?? []
      const content = flagged.length
        ? await api.properties.edit(tagged, {
            type: 'set',
            key: 'flagged_slides',
            value: flagged.map((n) => `s${n}`),
          })
        : tagged
      await api.notes.save(workspace, note.path, content)
      await api.notes.reindex(note.path, workspace, content)
      await api.pdf.storeSource(workspace, note.path, picked.path)
      addGitPendingPath(note.path)
      expandFolder(course)
      await refreshTree()
      openTab(note.path)
      showToast(`Imported "${picked.title}" as a lecture`)
      return note.path
    } catch (e) {
      const detail = e instanceof Error ? e.message : String(e)
      showToast(
        `Couldn't import "${picked.title}": ${detail}. Your PDF wasn't changed — if a lecture was partly created, delete it and try again.`,
      )
      return null
    }
  }, [pickPdf, importPages])
}
