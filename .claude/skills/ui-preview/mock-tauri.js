// Init script: fakes the Tauri IPC bridge so the shell opens a populated fixture
// workspace in a plain browser. Commands not listed here reject, same as without it.
// Unhandled commands are collected in window.__mockMisses.
// Edit NOTES / FOLDERS / CANVASES to preview other shapes (long titles, deep trees, empty).
(() => {
  const WS = 'C:/preview/Notes'
  const now = Date.now()
  const note = (rel, title, ageMin = 5) => ({
    id: rel,
    title,
    path: `${WS}/${rel}`,
    workspace: WS,
    updatedAt: Math.floor((now - ageMin * 60000) / 1000),
  })

  const NOTES = [
    note('Welcome.md', 'Welcome'),
    note('Algorithms/Big-O Notation.md', 'Big-O Notation', 30),
    note('Algorithms/Dijkstra with a deliberately long title that must truncate in the sidebar.md', 'Dijkstra with a deliberately long title that must truncate in the sidebar', 90),
    note('Lecture 7.md', 'Lecture 7', 600),
  ]
  const FOLDERS = [`${WS}/Algorithms`, `${WS}/Archive`]
  const CANVASES = [`${WS}/Overview.canvas`]

  const CONTENT = {
    [`${WS}/Welcome.md`]: '---\ntags: [cs, week-3]\nstatus: draft\n---\n\n# Welcome\n\nA paragraph with a [[Big-O Notation]] link and #tag.\n\n- [x] Done task\n- [ ] Open task\n\n```ts\nconst a = 1\n```\n',
  }

  const handlers = {
    initial_workspace: () => WS,
    initial_select_file: () => null,
    initial_single_note: () => false,
    recent_workspaces: () => [WS],
    remember_workspace: () => [WS],
    load_workspace: () => ({
      openTabs: [`${WS}/Welcome.md`],
      activeTab: `${WS}/Welcome.md`,
      expandedFolders: [`${WS}/Algorithms`],
      recentSearches: [],
      git: {},
    }),
    scan_workspace: () => ({ notes: NOTES, folders: FOLDERS, canvases: CANVASES }),
    list_notes: () => NOTES,
    open_note: (a) => CONTENT[a.path] ?? `# ${a.path.split('/').pop()}\n`,
    list_tags: () => ['cs', 'week-3'],
    read_bookmarks: () => '',
    watch_workspace: () => null,
    save_workspace: () => null,
    save_settings: () => null,
    save_note: () => null,
    reindex_note: () => null,
    report_dirty_paths: () => null,
    record_error: () => null,
    parse_note_properties: () => ({ properties: { tags: ['cs', 'week-3'], status: 'draft' }, error: null }),
    list_open_tasks: () => [],
    list_due_cards: () => [],
    is_release_build: () => false,
    detect_repo: () => null,
    list_trash: () => [],
    course_mastery: () => [
      { name: 'Halting Problem', state: 'Strong', points: 8, successDays: 2, reasons: ['3 evidence attempts, 3 successes worth 8 points on 2 days'], evidence: [
        { id: 'a', t: '2026-12-01T10:00:00Z', kind: 'exercise', item: 'Study/Halting Exercises.md#q1', score: 1, by: 'check', points: 3 },
        { id: 'b', t: '2026-12-02T10:00:00Z', kind: 'exercise', item: 'Study/Halting Exercises.md#q2', score: 0.9, by: 'check', points: 3 },
        { id: 'c', t: '2026-12-02T11:00:00Z', kind: 'recall', item: 'Study/Halting Recall.md#q1', score: 1, by: 'self', points: 1 },
        { id: 'd', t: '2026-12-03T11:00:00Z', kind: 'recall', item: 'Study/Halting Recall.md#q2', score: 0.3, by: 'self', points: 0 }] },
      { name: 'Reductions', state: 'Unfamiliar', points: 0, successDays: 0, reasons: ['no evidence yet'], evidence: [] },
    ],
    course_status: () => [
      { path: '/ws/Logic/Basics.md', notes: 'approved', concepts: 18, conceptDrafts: 0, items: 42, itemDrafts: 0 },
      { path: '/ws/Logic/Eq.md', notes: 'draft', concepts: 0, conceptDrafts: 0, items: 0, itemDrafts: 0 },
    ],
    list_courses: () => [{ path: '/ws/Logic', name: 'Logic and Computability', language: 'de', codeLanguage: 'pseudocode', ai: true, lectures: [{ path: '/ws/Logic/Basics.md', title: 'Propositional Logic', number: 1, materials: [] }, { path: '/ws/Logic/Eq.md', title: 'Equivalence Checking', number: 3, materials: [] }] }],
    backlinks_for_with_context: () => [],
    code_backlinks_for_with_context: () => [],
    unlinked_mentions_for_with_context: () => [],
  }

  const noop = () => undefined
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: noop }
  window.__TAURI_OS_PLUGIN_INTERNALS__ = { platform: 'windows', eol: '\r\n', family: 'windows', version: '10', arch: 'x86_64' }
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: 'main' }, currentWebview: { windowLabel: 'main', label: 'main' } },
    transformCallback: (cb) => {
      const id = Math.floor(Math.random() * 2 ** 31)
      window[`_${id}`] = cb
      return id
    },
    unregisterCallback: noop,
    convertFileSrc: (p) => p,
    invoke: async (cmd, args) => {
      if (cmd.startsWith('plugin:event|')) return 0
      if (cmd.startsWith('plugin:window|')) return cmd.endsWith('is_maximized') ? false : null
      const h = handlers[cmd]
      if (!h) {
        ;(window.__mockMisses ??= []).push(cmd)
        throw new Error(`mock-tauri: no handler for ${cmd}`)
      }
      return h(args ?? {})
    },
  }
})()
