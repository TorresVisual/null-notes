import type { CSSProperties } from 'react'
import { createRoot } from 'react-dom/client'
import type { Editor, Range } from '@tiptap/core'
import './index.css'
import 'katex/dist/katex.min.css'
import { TooltipProvider } from '../components/ui/tooltip'
import { NoteEditor } from '../editor/NoteEditor'
import { insertDiagram } from '../editor/toolbar/insertDiagram'
import { joinFrontmatter, splitFrontmatter } from '../lib/frontmatter'
import { useNotesStore } from '../store/notes'
import { DEFAULT_SETTINGS, useSettingsStore } from '../store/settings'
import { useWorkspaceStore } from '../store/workspace'
import type { AppSettings, NoteMetadata } from '../types'
import { currentHost, setHost, type EditorHost } from './host'
import { emit } from './tauri/event'
import { reportUnhandled } from './unhandled'

export type { Backend, EditorHost } from './host'

export interface EditorOptions {
  workspace: string
  notePath: string
  /** The whole file, frontmatter included. */
  content: string
  /** Every note in the workspace, for wiki-links and embeds. */
  notes?: NoteMetadata[]
  /** `.canvas` and `.base` paths, so an embedded base is recognised. */
  canvases?: string[]
  settings?: Partial<AppSettings>
}

export interface EmbeddedEditor {
  /** New document text (an undo, an edit made elsewhere), note list or settings. */
  update(changes: Partial<Pick<EditorOptions, 'content' | 'notes' | 'canvases' | 'settings'>>): void
  /** Files changed on disk; embeds that show them read them again. */
  filesChanged(paths: string[]): void
  destroy(): void
}

// The app answers these two commands with shell dialogs (the diagram picker and
// the flashcard type), which the embed does not bring along.
function insertNewDiagram(editor: Editor, range: Range | null) {
  if (range) editor.chain().focus().deleteRange(range).run()
  insertDiagram(editor, editor.storage.noteContext.notePath).catch((error: unknown) => {
    const detail = error instanceof Error ? error.message : String(error)
    currentHost().showError(`Couldn't insert the diagram: ${detail}`)
  })
}

const refuseFlashcard = () => reportUnhandled('Flashcards')

// The stores the app shell fills in and the editor only reads.
function fillStores({ notes = [], canvases = [], settings }: EditorOptions) {
  useNotesStore.setState({ notes, canvases })
  useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, ...settings } })
}

/**
 * Shows the editor in `element`, which the page must give a height: the note
 * scrolls inside it. For diagrams the page also serves `public/excalidraw-fonts`
 * and points `window.EXCALIDRAW_ASSET_PATH` at it, as the app's index.html does.
 */
export function mountEditor(element: HTMLElement, host: EditorHost, options: EditorOptions): EmbeddedEditor {
  setHost(host)
  useWorkspaceStore.setState({ path: options.workspace, openTab: (path) => host.openNote(path) })
  fillStores(options)

  const root = createRoot(element)
  let current = options

  function render() {
    const { notePath, content } = current
    const { frontmatter, body } = splitFrontmatter(content)
    const maxWidth = useSettingsStore.getState().settings.editorMaxWidthPx
    // The app's own wrappers: they bound the scroll area and hold the find bar.
    root.render(
      <TooltipProvider>
        <div className="editor-group" style={{ height: '100%' }}>
          <div className="editor-body">
            <div className="editor-scroll">
              <div className="editor-pane" style={{ '--editor-max-width': `${maxWidth}px` } as CSSProperties}>
                <NoteEditor
                  key={notePath}
                  content={body}
                  notePath={notePath}
                  spellcheck={false}
                  spellcheckLanguage="en"
                  history={false}
                  onChange={(markdown) => {
                    // Kept here too: without it, an undo back to the previous text
                    // would look like no change to the editor and be ignored.
                    current = { ...current, content: joinFrontmatter(frontmatter, markdown) }
                    render()
                    host.onChange(current.content)
                  }}
                  onFlashcardCommand={refuseFlashcard}
                  onDiagramCommand={insertNewDiagram}
                />
              </div>
            </div>
          </div>
        </div>
      </TooltipProvider>,
    )
  }

  render()

  return {
    update(changes) {
      current = { ...current, ...changes }
      fillStores(current)
      render()
    },
    filesChanged: (paths) => emit('workspace-changed', paths),
    destroy: () => root.unmount(),
  }
}
