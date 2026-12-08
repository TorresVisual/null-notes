import { invoke } from '@tauri-apps/api/core'
import type { BaseRow, PropertiesResult, PropertyEdit, NoteMetadata, WorkspaceState, WorkspaceTree, SearchPage, SearchSort, AppSettings, GraphLink, GraphTag, RepoMode, CommitOutcome, PushOutcome, PullOutcome, RebaseOutcome, RepoInitOutcome, TemplateMetadata, CrossRefTarget, OpenTask, DueCard, Grade, NoteHistoryEntry, GithubRepo, GithubDeviceCode, GithubPollOutcome, BacklinkEntry, PrinterInfo, McGradeResult, CardSummary, ErrorLogEntry, TrashEntry, CourseOverview, LectureStatus, LecturePlan, LectureOutcome, ConceptDraft, ConceptMastery, Recommendation,
  Game, ItemDraft, PracticeQuestion, ExamSpec, ExamSitting, Critique, DraftFlag, MergeOutcome, MergeSnapshot, CodeLinkStatus, CodeLinkTarget, StudyKind, LessonEntry, LessonParsed } from '../types'
import type { PdfPage, PdfMarkdownImport } from '../pdf/types'
import { useWorkspaceStore } from '../store/workspace'
import { sidecarDir } from './pathPrefix'
import { isMobile } from './platform'
import { getStoredGitToken } from './gitCredentials'

export const api = {
  base: {
    create: (workspace: string, folder: string, name: string) =>
      invoke<string>('create_base', { workspace, folder, name }),
  },
  properties: {
    listRows: (workspace: string) => invoke<BaseRow[]>('list_base_rows', { workspace }),
    parse: (content: string) => invoke<PropertiesResult>('parse_note_properties', { content }),
    edit: (content: string, edit: PropertyEdit) =>
      invoke<string>('edit_content_property', { content, edit }),
    writeProperty: (
      workspace: string,
      path: string,
      key: string,
      expected: unknown,
      value: unknown,
    ) =>
      invoke<void>('write_note_property', {
        workspace,
        path,
        key,
        expected: expected ?? null,
        value: value ?? null,
      }),
    createNote: (
      workspace: string,
      folder: string,
      title: string,
      properties: Record<string, unknown>,
    ) => invoke<NoteMetadata>('create_note_with_properties', { workspace, folder, title, properties }),
  },
  course: {
    create: (workspace: string, parent: string, name: string, language?: string) =>
      invoke<string>('create_course', { workspace, parent, name, language: language ?? null }),
    markWorkspace: (workspace: string) => invoke<void>('mark_workspace_course', { workspace }),
    createLecture: (workspace: string, course: string, title: string, number?: number) =>
      invoke<NoteMetadata>('create_lecture', { workspace, course, title, number: number ?? null }),
    list: (workspace: string) => invoke<CourseOverview[]>('list_courses', { workspace }),
    setAi: (workspace: string, coursePath: string, enabled: boolean) =>
      invoke<void>('set_course_ai', { workspace, coursePath, enabled }),
    generate: (workspace: string, notePath: string, kind: StudyKind) => {
      type Report = { written: number; kept: number }
      const args = { workspace, notePath }
      if (kind === 'recall') return invoke<Report>('generate_recall', args)
      if (kind === 'exercises') return invoke<Report>('generate_exercises', args)
      return invoke<Report>('generate_flashcards', args)
    },
    lessonPrompt: (workspace: string, notePath: string) =>
      invoke<string>('lesson_prompt', { workspace, notePath }),
    readLessonResult: (workspace: string, notePath: string, text: string) =>
      invoke<LessonParsed>('read_lesson_result', { workspace, notePath, text }),
    recordLesson: (workspace: string, notePath: string, entries: LessonEntry[]) =>
      invoke<void>('record_lesson', { workspace, notePath, entries }),
    attachMaterial: (workspace: string, notePath: string, file: string) =>
      invoke<string>('attach_material', { workspace, notePath, file }),
    approveDraft: (workspace: string, path: string, slidesPath: string | null, overrides: string[]) =>
      invoke<void>('approve_draft', { workspace, path, slidesPath, overrides }),
    draftFlags: (workspace: string, path: string, slidesPath: string) =>
      invoke<DraftFlag[]>('draft_flags', { workspace, path, slidesPath }),
    judgeDraft: (workspace: string, path: string, slidesPath: string) =>
      invoke<DraftFlag[]>('judge_draft', { workspace, path, slidesPath }),
    imageToMermaid: (workspace: string, notePath: string, imagePath: string) =>
      invoke<string>('image_to_mermaid', { workspace, notePath, imagePath }),
    draftTrace: (workspace: string, notePath: string, pseudocode: string) =>
      invoke<unknown>('draft_trace', { workspace, notePath, pseudocode }),
    imageToSvg: (workspace: string, notePath: string, imagePath: string) =>
      invoke<string>('image_to_svg', { workspace, notePath, imagePath }),
    draftVersions: (workspace: string, path: string) =>
      invoke<string[]>('draft_versions', { workspace, path }),
    recordDraftVersion: (workspace: string, path: string, text: string) =>
      invoke<void>('record_draft_version', { workspace, path, text }),
    extractConcepts: (workspace: string, notePath: string) =>
      invoke<{ written: number; kept: number }>('extract_concepts', { workspace, notePath }),
    planLecture: (workspace: string, slidesPath: string) =>
      invoke<LecturePlan>('plan_lecture', { workspace, slidesPath }),
    processLecture: (workspace: string, slidesPath: string) =>
      invoke<LectureOutcome>('process_lecture', { workspace, slidesPath }),
    cancelProcessLecture: (slidesPath: string) =>
      invoke<void>('cancel_process_lecture', { slidesPath }),
    conceptDrafts: (workspace: string, coursePath: string) =>
      invoke<ConceptDraft[]>('concept_drafts', { workspace, coursePath }),
    status: (workspace: string, coursePath: string) =>
      invoke<LectureStatus[]>('course_status', { workspace, coursePath }),
    courseMastery: (workspace: string, coursePath: string) =>
      invoke<ConceptMastery[]>('course_mastery', { workspace, coursePath }),
    courseQueue: (workspace: string, coursePath: string) =>
      invoke<Recommendation[]>('course_queue', { workspace, coursePath }),
    courseGame: (workspace: string, coursePath: string) =>
      invoke<Game | null>('course_game', { workspace, coursePath }),
    getGamification: (workspace: string) => invoke<boolean>('get_gamification', { workspace }),
    setGamification: (workspace: string, enabled: boolean) =>
      invoke<void>('set_gamification', { workspace, enabled }),
    approveConcept: (workspace: string, coursePath: string, path: string, overrides: string[]) =>
      invoke<void>('approve_concept', { workspace, coursePath, path, overrides }),
    rejectConcept: (workspace: string, coursePath: string, path: string) =>
      invoke<void>('reject_concept', { workspace, coursePath, path }),
    itemDrafts: (workspace: string, coursePath: string) =>
      invoke<ItemDraft[]>('item_drafts', { workspace, coursePath }),
    approveItem: (workspace: string, coursePath: string, path: string) =>
      invoke<void>('approve_item', { workspace, coursePath, path }),
    rejectItem: (workspace: string, coursePath: string, path: string) =>
      invoke<void>('reject_item', { workspace, coursePath, path }),
    editItem: (workspace: string, coursePath: string, path: string, text: string) =>
      invoke<void>('edit_item', { workspace, coursePath, path, text }),
    practiceQuestions: (workspace: string, coursePath: string) =>
      invoke<PracticeQuestion[]>('practice_questions', { workspace, coursePath }),
    critiqueAnswer: (workspace: string, coursePath: string, item: string, id: string, answer: string) =>
      invoke<Critique>('critique_answer', { workspace, coursePath, item, id, answer }),
    gradeAnswer: (workspace: string, coursePath: string, item: string, id: string, answer: string, score: number, hintsUsed: number) =>
      invoke<void>('grade_answer', { workspace, coursePath, item, id, answer, score, hintsUsed }),
    importPastExam: (workspace: string, coursePath: string, files: string[]) =>
      invoke<{ written: number; kept: number }>('import_past_exam', { workspace, coursePath, files }),
    listPastExams: (workspace: string, coursePath: string) =>
      invoke<string[]>('list_past_exams', { workspace, coursePath }),
    saveExamSpec: (workspace: string, coursePath: string, name: string, spec: ExamSpec) =>
      invoke<void>('save_exam_spec', { workspace, coursePath, name, spec }),
    listExamSpecs: (workspace: string, coursePath: string) =>
      invoke<string[]>('list_exam_specs', { workspace, coursePath }),
    generateCheatSheet: (workspace: string, notePath: string) =>
      invoke<NoteMetadata>('generate_cheat_sheet', { workspace, notePath }),
    generateGlossary: (workspace: string, coursePath: string) =>
      invoke<NoteMetadata>('generate_glossary', { workspace, coursePath }),
    exportAnki: (workspace: string, coursePath: string, dest: string) =>
      invoke<{ cards: number; skipped: number }>('export_anki', { workspace, coursePath, dest }),
    bossSitting: (workspace: string, coursePath: string, lecture: string) =>
      invoke<ExamSitting>('boss_sitting', { workspace, coursePath, lecture }),
    examSitting: (workspace: string, coursePath: string, name: string) =>
      invoke<ExamSitting>('exam_sitting', { workspace, coursePath, name }),
    gradeExamAnswer: (workspace: string, coursePath: string, item: string, id: string, answer: string, score: number) =>
      invoke<void>('grade_exam_answer', { workspace, coursePath, item, id, answer, score }),
    logPrediction: (workspace: string, notePath: string, frame: number, answer: string, score: number) =>
      invoke<void>('log_prediction', { workspace, notePath, frame, answer, score }),
    runChallenge: (workspace: string, coursePath: string, item: string, id: string, code: string) =>
      invoke<boolean>('run_challenge', { workspace, coursePath, item, id, code }),
    checkPseudocode: (workspace: string, coursePath: string, item: string, id: string, code: string) =>
      invoke<string[]>('check_pseudocode', { workspace, coursePath, item, id, code }),
    saveEvalCandidate: (workspace: string, slidesPath: string, section: string) =>
      invoke<string>('save_eval_candidate', { workspace, slidesPath, section }),
  },
  canvas: {
    create: (workspace: string, folder: string, name: string) =>
      invoke<string>('create_canvas', { workspace, folder, name }),
    rename: (workspace: string, path: string, newName: string) =>
      invoke<string>('rename_canvas', { workspace, path, newName }),
  },
  notes: {
    list: (workspace: string) =>
      invoke<NoteMetadata[]>('list_notes', { workspace }),
    scan: (workspace: string, shownDotFolders: string[]) =>
      invoke<WorkspaceTree>('scan_workspace', { workspace, shownDotFolders }),
    open: (workspace: string, path: string) =>
      invoke<string>('open_note', { workspace, path }),
    save: (workspace: string, path: string, content: string) =>
      invoke<void>('save_note', { workspace, path, content }),
    reindex: (path: string, workspace: string, content: string) =>
      invoke<void>('reindex_note', { path, workspace, content }),
    reindexFromDisk: (path: string, workspace: string) =>
      invoke<boolean>('reindex_from_disk', { path, workspace }),
    create: (workspace: string, folder: string, title: string) =>
      invoke<NoteMetadata>('create_note', { workspace, folder, title }),
    rename: (path: string, newTitle: string, workspace: string) =>
      invoke<NoteMetadata>('rename_note', { path, newTitle, workspace }),
    delete: (workspace: string, path: string) =>
      invoke<TrashEntry>('delete_note', { workspace, path }),
    search: (
      workspace: string,
      query: string,
      folder: string | null,
      tag: string | null,
      blockType: string | null,
      task: string | null,
      allWorkspaces = false,
      sort: SearchSort = 'relevance',
      offset = 0,
    ) =>
      invoke<SearchPage>('search_notes', {
        workspace,
        query,
        folder,
        tag,
        blockType,
        task,
        allWorkspaces,
        sort,
        offset,
      }),
    listTags: (workspace: string) =>
      invoke<string[]>('list_tags', { workspace }),
    notesWithTag: (workspace: string, tag: string) =>
      invoke<NoteMetadata[]>('notes_with_tag', { workspace, tag }),
    renameTag: (oldTag: string, newTag: string, workspace: string) =>
      invoke<number>('rename_tag', { oldTag, newTag, workspace }),
    backlinksFor: (workspace: string, path: string) =>
      invoke<NoteMetadata[]>('backlinks_for', { workspace, path }),
    backlinksForWithContext: (workspace: string, path: string) =>
      invoke<BacklinkEntry[]>('backlinks_for_with_context', { workspace, path }),
    codeBacklinksForWithContext: (workspace: string, target: string) =>
      invoke<BacklinkEntry[]>('code_backlinks_for_with_context', { workspace, target }),
    unlinkedMentionsForWithContext: (workspace: string, title: string, notePath: string) =>
      invoke<BacklinkEntry[]>('unlinked_mentions_for_with_context', { workspace, title, notePath }),
    createFolder: (parent: string, name: string) =>
      invoke<string>('create_folder', { parent, name }),
    splitIntoTasks: (markdown: string) =>
      invoke<string>('split_into_tasks', { markdown }),
    resolveCodeLinks: (
      workspace: string,
      notePath: string,
      targets: CodeLinkTarget[],
    ) => invoke<CodeLinkStatus[]>('resolve_code_links', { workspace, notePath, targets }),
    openInEditor: (workspace: string, target: string, line: number | null) =>
      invoke<void>('open_in_editor', { workspace, target, line }),
    renameFolder: (oldPath: string, newPath: string) =>
      invoke<void>('rename_folder', { oldPath, newPath }),
    deleteFolder: (workspace: string, path: string) =>
      invoke<TrashEntry>('delete_folder', { workspace, path }),
    moveNote: (path: string, destFolder: string, workspace: string) =>
      invoke<string>('move_note', { path, destFolder, workspace }),
    extract: (workspace: string, sourcePath: string, title: string, markdown: string) =>
      invoke<NoteMetadata>('extract_to_note', { workspace, sourcePath, title, markdown }),
    merge: (workspace: string, sourcePath: string, destPath: string) =>
      invoke<MergeOutcome>('merge_note', { workspace, sourcePath, destPath }),
    undoMerge: (workspace: string, trashId: string, snapshots: MergeSnapshot[]) =>
      invoke<string>('undo_merge', { workspace, trashId, snapshots }),
    duplicate: (path: string, workspace: string) =>
      invoke<NoteMetadata>('duplicate_note', { path, workspace }),
    exportZip: (workspace: string, source: string, dest: string) =>
      invoke<void>('export_zip', { workspace, source, dest }),
    reveal: (workspace: string, path: string) =>
      invoke<void>('reveal_note', { workspace, path }),
    openExternally: (workspace: string, path: string) =>
      invoke<void>('open_note_externally', { workspace, path }),
    graphLinks: (workspace: string) =>
      invoke<GraphLink[]>('graph_links', { workspace }),
    graphTags: (workspace: string) =>
      invoke<GraphTag[]>('graph_tags', { workspace }),
    resolveCrossRefs: (workspace: string, targets: CrossRefTarget[]) =>
      invoke<(string | null)[]>('resolve_cross_refs', { workspace, targets }),
    listOpenTasks: (workspace: string) =>
      invoke<OpenTask[]>('list_open_tasks', { workspace }),
    toggleTask: (path: string, position: number, workspace: string) =>
      invoke<void>('toggle_task', { path, position, workspace }),
    generateFormulaSheet: (workspace: string, folder: string | null, tag: string | null) =>
      invoke<NoteMetadata>('generate_formula_sheet', { workspace, folder, tag }),
    generateSolutionsSheet: (workspace: string, folder: string | null, tag: string | null) =>
      invoke<NoteMetadata>('generate_solutions_sheet', { workspace, folder, tag }),
    listDueCards: (workspace: string, allWorkspaces = false) =>
      invoke<DueCard[]>('list_due_cards', { workspace, allWorkspaces }),
    gradeCard: (path: string, position: number, grade: Grade, workspace: string) =>
      invoke<void>('grade_card', { path, position, grade, workspace }),
    getCardSchedule: (path: string, position: number) =>
      invoke<string | null>('get_card_schedule', { path, position }),
    restoreCardSchedule: (path: string, position: number, previous: string | null, workspace: string) =>
      invoke<void>('restore_card_schedule', { path, position, previous, workspace }),
    gradeMcCard: (path: string, position: number, picked: number[], workspace: string) =>
      invoke<McGradeResult>('grade_mc_card', { path, position, picked, workspace }),
    setCardSuspended: (path: string, position: number, suspended: boolean, workspace: string) =>
      invoke<void>('set_card_suspended', { path, position, suspended, workspace }),
    listAllCards: (workspace: string) =>
      invoke<CardSummary[]>('list_all_cards', { workspace }),
    listCramCards: (workspace: string, streak: number, struggling: boolean) =>
      invoke<DueCard[]>('list_cram_cards', { workspace, streak, struggling }),
    listTagCards: (workspace: string, tags: string[]) =>
      invoke<DueCard[]>('list_tag_cards', { workspace, tags }),
  },
  templates: {
    list: (workspace: string) =>
      invoke<TemplateMetadata[]>('list_templates', { workspace }),
    read: (workspace: string, path: string) =>
      invoke<string>('read_template', { workspace, path }),
    seedDefaults: (workspace: string) =>
      invoke<TemplateMetadata[]>('seed_default_templates', { workspace }),
    createNote: (workspace: string, folder: string, title: string, content: string) =>
      invoke<NoteMetadata>('create_note_from_template', { workspace, folder, title, content }),
  },
  window: {
    confirmClose: () => invoke<void>('confirm_close'),
    exitApp: () => invoke<void>('exit_app'),
    isReleaseBuild: () => invoke<boolean>('is_release_build'),
  },
  bookmarks: {
    read: (workspace: string) => invoke<string>('read_bookmarks', { workspace }),
    write: (workspace: string, content: string) =>
      invoke<void>('write_bookmarks', { workspace, content }),
  },
  scheduler: {
    get: (workspace: string) =>
      invoke<{ scheduler: 'sm2' } | { scheduler: 'fsrs'; retention: number }>('get_scheduler', { workspace }),
    set: (workspace: string, fsrs: boolean, retention?: number) =>
      invoke<void>('set_scheduler', { workspace, fsrs, retention }),
  },
  workspace: {
    watch: (workspace: string) =>
      invoke<void>('watch_workspace', { workspace }),
    load: (path: string) =>
      invoke<WorkspaceState>('load_workspace', { path }),
    save: (path: string, state: WorkspaceState) =>
      invoke<void>('save_workspace', { path, state }),
    recents: () =>
      invoke<string[]>('recent_workspaces'),
    remember: (path: string) =>
      invoke<string[]>('remember_workspace', { path }),
    delete: (path: string) =>
      invoke<string[]>('delete_workspace', { path }),
    initialWorkspace: () =>
      invoke<string | null>('initial_workspace'),
    initialSelectFile: () =>
      invoke<string | null>('initial_select_file'),
    initialSingleNote: () =>
      invoke<boolean>('initial_single_note'),
  },
  git: {
    detectRepo: (workspace: string) =>
      invoke<RepoMode | null>('detect_repo', { workspace }),
    detectPriorAutomation: (workspace: string) =>
      invoke<boolean>('detect_prior_automation', { workspace }),
    autoCommit: (workspace: string, mode: RepoMode, paths: string[], skipHooks: boolean) =>
      invoke<CommitOutcome>('auto_commit', { workspace, mode, paths, skipHooks }),
    pushNotes: async (workspace: string, mode: RepoMode, allowCodeRepoPush: boolean) => {
      const args: Record<string, unknown> = { workspace, mode, allowCodeRepoPush }
      if (isMobile()) args.token = await getStoredGitToken()
      return invoke<PushOutcome>('push_notes', args)
    },
    fetchAndCompare: async (workspace: string) => {
      const args: Record<string, unknown> = { workspace }
      if (isMobile()) args.token = await getStoredGitToken()
      return invoke<PullOutcome>('fetch_and_compare', args)
    },
    rebaseOntoRemote: (workspace: string) =>
      invoke<RebaseOutcome>('rebase_onto_remote', { workspace }),
    initNotesRepo: (workspace: string, createGithubRemote: boolean) =>
      invoke<RepoInitOutcome>('init_notes_repo', { workspace, createGithubRemote }),
    listNoteHistory: (workspace: string, notePath: string) =>
      invoke<NoteHistoryEntry[]>('list_note_history', { workspace, notePath }),
    readNoteAtCommit: (workspace: string, relativePath: string, sha: string) =>
      invoke<string>('read_note_at_commit', { workspace, relativePath, sha }),
    listGithubRepos: () =>
      invoke<GithubRepo[]>('list_github_repos'),
    cloneRepo: async (url: string, parentDir: string) => {
      const args: Record<string, unknown> = { url, parentDir }
      if (isMobile()) args.token = await getStoredGitToken()
      return invoke<string>('clone_repo', args)
    },
    githubDeviceStart: () =>
      invoke<GithubDeviceCode>('github_device_start'),
    githubDevicePoll: (deviceCode: string) =>
      invoke<GithubPollOutcome>('github_device_poll', { deviceCode }),
    getGitToken: () =>
      invoke<string>('get_git_token'),
    setGitToken: (token: string) =>
      invoke<void>('set_git_token', { token }),
  },
  cli: {
    reportDirtyPaths: (workspace: string, paths: string[]) =>
      invoke<void>('report_dirty_paths', { workspace, paths }),
  },
  settings: {
    load: () =>
      invoke<AppSettings>('load_settings'),
    save: (settings: AppSettings) =>
      invoke<void>('save_settings', { settings }),
  },
  spell: {
    check: (lang: string, words: string[]) =>
      invoke<string[]>('spell_check', { lang, words }),
    suggest: (lang: string, word: string) =>
      invoke<string[]>('spell_suggest', { lang, word }),
  },
  trash: {
    list: (workspace: string) =>
      invoke<TrashEntry[]>('list_trash', { workspace }),
    restore: (workspace: string, id: string) =>
      invoke<string>('restore_trash_entry', { workspace, id }),
    purge: (id: string) =>
      invoke<void>('purge_trash_entry', { id }),
    empty: (workspace: string) =>
      invoke<void>('empty_trash', { workspace }),
  },
  errorLog: {
    record: (source: string, message: string, context: string | null) =>
      invoke<void>('record_error', { source, message, context }),
    list: () =>
      invoke<ErrorLogEntry[]>('list_errors'),
    clear: () =>
      invoke<void>('clear_errors'),
  },
  assets: {
    write: async (notePath: string, mime: string, data: number[]): Promise<string> => {
      const relative = await invoke<string>('write_note_asset', { notePath, mime, data })
      // Otherwise a pasted/dropped image never enters the auto-commit's
      // pending list — only the note.md that links to it does.
      useWorkspaceStore.getState().addGitPendingPath(sidecarDir(notePath, 'assets'))
      return relative
    },
    read: (notePath: string, relative: string) =>
      invoke<string>('read_note_asset', { notePath, relative }),
    gc: (notePath: string, content: string) =>
      invoke<void>('gc_note_assets', { notePath, content }),
  },
  pdf: {
    ensureDir: (notePath: string) =>
      invoke<string>('ensure_pdf_dir', { notePath }),
    importPages: async (pdfPath: string, notePath: string): Promise<PdfPage[]> => {
      const pages = await invoke<PdfPage[]>('import_pdf_pages', { pdfPath, notePath })
      // Otherwise imported PDF pages never enter the auto-commit's pending
      // list — only the note.md that embeds them does.
      useWorkspaceStore.getState().addGitPendingPath(sidecarDir(notePath, 'pdf'))
      return pages
    },
    readPage: (path: string) =>
      invoke<string>('read_pdf_page', { path }),
    readSlide: (workspace: string, slidesPath: string, slide: number) =>
      invoke<string>('read_slide_image', { workspace, slidesPath, slide }),
    findPage: (notePath: string, term: string) =>
      invoke<number | null>('find_pdf_page', { notePath, term }),
    hasTextLayer: (pdfPath: string) =>
      invoke<boolean>('pdf_has_text_layer', { pdfPath }),
    importMarkdown: (pdfPath: string, slideAnchors = false, course?: { workspace: string; path: string }) =>
      invoke<PdfMarkdownImport>('import_pdf_markdown', {
        pdfPath,
        slideAnchors,
        workspace: course?.workspace ?? null,
        course: course?.path ?? null,
      }),
    storeSource: (workspace: string, notePath: string, pdfPath: string) =>
      invoke<string>('store_source_pdf', { workspace, notePath, pdfPath }),
  },
  terminal: {
    open: (workspace: string, notePath: string | null) =>
      invoke<void>('terminal_open', { workspace, notePath }),
    write: (data: string) =>
      invoke<void>('terminal_write', { data }),
    resize: (cols: number, rows: number) =>
      invoke<void>('terminal_resize', { cols, rows }),
    close: () =>
      invoke<void>('terminal_close'),
  },
  codeFormat: {
    format: (language: string, source: string, indentWidth: number, useTab: boolean) =>
      invoke<string>('format_code', { language, source, indentWidth, useTab }),
  },
  codeRun: {
    run: (runId: string, language: string, source: string, timeoutSecs: number) =>
      invoke<void>('run_code', { runId, language, source, timeoutSecs }),
    sendInput: (runId: string, text: string) =>
      invoke<void>('send_input', { runId, text }),
    stop: (runId: string) =>
      invoke<void>('stop_run', { runId }),
    installPackage: (pkg: string) =>
      invoke<string>('install_python_package', { package: pkg }),
  },
  printing: {
    listPrinters: () =>
      invoke<PrinterInfo[]>('list_printers'),
    exportPdf: (path: string) =>
      invoke<void>('export_pdf', { path }),
    printDocument: (printerName: string) =>
      invoke<void>('print_document', { printerName }),
  },
}
