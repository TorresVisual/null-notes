import type { GroupLayout } from '../lib/editorGroups'

export interface NoteMetadata {
  id: string
  title: string
  path: string
  workspace: string
  updatedAt: number
}

export interface WorkspaceTree {
  notes: NoteMetadata[]
  folders: string[]
  canvases: string[]
}

export interface BaseRow {
  path: string
  title: string
  properties: Record<string, unknown>
  parseError: string | null
  ctime: number
  mtime: number
  size: number
  tags: string[]
  links: string[]
  backlinks: string[]
}

export type PropertyEdit =
  | { type: 'set'; key: string; value: unknown }
  | { type: 'remove'; key: string }
  | { type: 'rename'; from: string; to: string }

export interface PropertiesResult {
  properties: Record<string, unknown>
  error: string | null
}

export interface CanvasViewport {
  x: number
  y: number
  zoom: number
}

export interface BacklinkEntry {
  note: NoteMetadata
  snippet: string | null
}

export type CodeLinkStatus = 'ok' | 'missing' | 'stale'

export interface CodeLinkTarget {
  target: string
  line: number | null
}

export interface SearchResult {
  path: string
  title: string
  workspace: string
  updatedAt: number
  snippet: string
}

export interface SearchPage {
  results: SearchResult[]
  total: number
}

export type SearchSort = 'relevance' | 'modified' | 'name'

export interface GitWorkspaceConfig {
  /** Whether the one-time "enable auto-commit?" prompt has been answered. */
  prompted: boolean
  autoCommit: boolean
  /** Minutes of no note activity before a pending batch is committed. */
  idleMinutes: number
  /** Per-workspace opt-out of running commit hooks on an auto-commit. */
  skipHooks: boolean
  /** Push after each auto-commit — only consulted when repoMode is 'notesOnly' or 'notesMonorepo'. */
  autoPush: boolean
  /**
   * Explicit per-workspace override for a `codeRepo` workspace: "I've
   * checked this repo and it's fine to auto-push here." Off by default and
   * only ever flipped on through a confirm dialog — `codeRepo` otherwise
   * never auto-pushes, at any setting.
   */
  allowCodeRepoPush: boolean
}

export interface WorkspaceState {
  openTabs: string[]
  activeTab: string | null
  layout?: GroupLayout
  /** Read-only legacy (#54): a file written before editor groups. Never written. */
  secondaryTab?: string | null
  splitRatio?: number
  sidebarCollapsed?: boolean
  tagsCollapsed?: boolean
  pinnedTabs?: string[]
  canvasViewports?: Record<string, CanvasViewport>
  expandedFolders: string[]
  recentSearches: string[]
  git: GitWorkspaceConfig
}

/**
 * Which of P5's Git modes a workspace is in, or null when it isn't a Git
 * repository at all. 'notesMonorepo': the workspace is a subtree of a repo,
 * but every directory between it and the repo root holds nothing but
 * sibling note-workspaces — a multi-course repo, not someone else's source,
 * so it gets 'notesOnly'-like auto-push treatment.
 */
export type RepoMode = 'notesOnly' | 'codeRepo' | 'notesMonorepo'

export type GitCommitStatus = 'idle' | 'committing' | 'committed' | 'skipped' | 'error' | 'pushFailed'

export type CommitOutcome =
  | { kind: 'committed' }
  | { kind: 'skipped'; reason: string }
  | { kind: 'nothingToCommit' }
  | { kind: 'hookFailed'; output: string }

export type PushOutcome =
  | { kind: 'pushed' }
  | { kind: 'noRemote' }
  | { kind: 'authFailed'; output: string }
  | { kind: 'rejected'; output: string }

export type PullOutcome =
  | { kind: 'upToDate' }
  | { kind: 'fastForwarded' }
  | { kind: 'diverged'; ahead: number; behind: number; localPaths: string[]; remotePaths: string[] }
  | { kind: 'ahead'; ahead: number }
  | { kind: 'noRemote' }
  | { kind: 'noUpstream'; ahead: number }
  | { kind: 'blocked'; output: string; paths: string[] }

export type RebaseOutcome =
  | { kind: 'rebased' }
  | { kind: 'aborted'; output: string }

export type RepoInitOutcome =
  | { kind: 'initializedWithRemote' }
  | { kind: 'initializedLocalOnly'; remoteAddCommand: string }

export interface NoteHistoryEntry {
  sha: string
  timestampMs: number
  message: string
  path: string
}

export interface DraftFlag {
  key: string
  layer: 'check' | 'judge'
  anchor: string
  kind: string
  severity: string | null
  text: string
}

export interface ConceptDraft {
  path: string
  name: string
  definition: string
  lecture: string | null
  flags: DraftFlag[]
}

export type MasteryState = 'Unfamiliar' | 'Learning' | 'Developing' | 'Strong' | 'Mastered'

export interface EvidenceRow {
  id: string
  t: string
  kind: string
  item: string
  score: number
  by: string
  points: number
}

export interface ConceptMastery {
  name: string
  state: MasteryState
  points: number
  successDays: number
  reasons: string[]
  evidence: EvidenceRow[]
  repeated: RepeatedMistake[]
  requires: string[]
}

export interface Recommendation {
  name: string
  score: number
  reasons: string[]
}

export interface XpGain {
  attempt: string
  t: string
  kind: string
  item: string
  xp: number
}

export interface Boss {
  lecture: string
  level: number
  unlocked: boolean
  waiting: string[]
}

export interface Game {
  xp: number
  level: number
  streakDays: number
  gains: XpGain[]
  quests: { name: string; score: number; reasons: string[] }[]
  bosses: Boss[]
}

export interface RepeatedMistake {
  item: string
  kind: string
  misses: number
  last: string
}

export interface ItemDraft {
  path: string
  name: string
  kind: string
  concepts: string[]
  source: string
  unverified: boolean
  text: string
}

export interface PracticeQuestion {
  item: string
  id: string
  concepts: string[]
  prompt: string
  hints: string[]
  solution: string
}

export interface ExamSpec {
  lectures: string[]
  minutes: number
  difficulty: string | null
  sections: { kind: string; count: number; points: number }[]
}

export interface ExamSitting {
  minutes: number
  points: number
  questions: PracticeQuestion[]
}

export interface Critique {
  feedback: string
  advice: number
  followUp: string | null
}

export type LectureStep = 'draft' | 'check' | 'concepts'

export interface LecturePlan {
  steps: { step: LectureStep; runs: number }[]
  runs: number
}

export interface LectureOutcome {
  stop: 'review' | 'cancelled'
  steps: LectureStep[]
  flags: unknown[]
  concepts: { written: number; kept: number } | null
  notesPath: string | null
  costUsd: number
}

export interface LectureProgress {
  step: LectureStep
  done: number
  total: number
  costUsd: number
}

export interface CourseOverview {
  path: string
  name: string
  language: string
  codeLanguage: string
  ai: boolean
  lectures: { path: string; title: string; number: number; materials: string[] }[]
}

export interface LectureStatus {
  path: string
  notes: 'none' | 'draft' | 'approved' | 'own'
  concepts: number
  conceptDrafts: number
  items: number
  itemDrafts: number
}

export interface TrashEntry {
  id: string
  workspace: string
  originalPath: string
  isFolder: boolean
  name: string
  trashedAt: number
}

export interface MergeSnapshot {
  path: string
  before: string
  after: string
}

export interface MergeOutcome {
  trash: TrashEntry
  snapshots: MergeSnapshot[]
}

export interface GithubRepo {
  nameWithOwner: string
  url: string
  isPrivate: boolean
}

export interface GithubDeviceCode {
  deviceCode: string
  userCode: string
  verificationUri: string
  expiresIn: number
  interval: number
}

export type GithubPollOutcome = 'pending' | 'slowDown' | 'authorized' | 'expired' | 'denied'

export type PdfImportMode = 'pages' | 'markdown'

export type CodeIndentChar = 'space' | 'tab'

export type CodeTheme = 'material-ocean' | 'one-dark'

export interface AppSettings {
  autosaveDebounceMs: number
  editorMaxWidthPx: number
  spellcheck: boolean
  /** Default dictionary for notes without their own `lang` property: `de` or `en`. */
  spellcheckLanguage: string
  /** Words added from the spellcheck menu; never flagged again. */
  spellcheckWords: string[]
  pdfImportMode: PdfImportMode
  /** Launch template for code deep links, with {file} and {line} placeholders. */
  editorCommand: string
  /** Shell a terminal pane spawns, e.g. `powershell` or `wsl -d Ubuntu`. */
  terminalShell: string
  /** Width of one indent level in a code block. Ignored when `codeIndentChar` is `'tab'`. */
  codeIndentWidth: number
  codeIndentChar: CodeIndentChar
  codeTheme: CodeTheme
  /** Independent of the editor's own prose font size. */
  codeFontSizePx: number
  /** Interpreter for `python` code blocks. Empty means "detect on next load." */
  pythonCommand: string
  /** Compiler for `cpp`/`c++`/`c` code blocks. MSVC's `cl.exe` isn't detected. */
  cppCompilerCommand: string
  /** Wall-clock seconds before a running code block is killed automatically. */
  codeRunTimeoutSecs: number
  /** Command id → key combo, only where it differs from the default; `""` means cleared. */
  keymap: Record<string, string>
  /** Raster tile URL template for a base's map layout; `{z}`, `{x}`, `{y}` placeholders. */
  mapTileUrl: string
  /** Whether the `nullnotes` CLI may reach the app. Applies on next launch. */
  cliAccess: boolean
  /** Base size of note prose; headings, lists and tables are `em` and follow it. */
  proseFontSizePx: number
  proseLineHeight: number
  /** Whole-app zoom, in percent. */
  uiZoomPct: number
  /** Dot-folders the workspace scan lists instead of skipping, e.g. `.null`. */
  shownDotFolders: string[]
  /** Command id run by a pull-down from the top of a note or Home on mobile; `""` turns the gesture off. */
  pullDownCommand: string
  /** Ordered item ids in the mobile editing toolbar; `null` means the built-in default list. */
  mobileToolbar: string[] | null
}

export interface ErrorLogEntry {
  timestamp: string
  source: string
  message: string
  context: string | null
}

export interface GraphLink {
  sourcePath: string
  targetTitle: string
}

export interface GraphTag {
  notePath: string
  tag: string
}

export interface TemplateMetadata {
  name: string
  path: string
}

export interface DiagramMetadata {
  jsonPath: string
  svgPath: string
  noteTitle: string
}

export interface CrossRefTarget {
  calloutType: string
  number: string
}

export interface OpenTask {
  notePath: string
  noteTitle: string
  text: string
  position: number
}

export type Grade = 'again' | 'hard' | 'good' | 'easy'

export interface DueCard {
  notePath: string
  noteTitle: string
  workspace: string
  kind: string
  front: string
  back: string
  position: number
  options: string[]
  streak: number
}

export interface McGradeResult {
  correct: number[]
}

export interface CardSummary {
  notePath: string
  noteTitle: string
  kind: string
  front: string
  back: string
  position: number
  due: string
  interval: number
  streak: number
  lapses: number
  suspended: boolean
  tags: string[]
}

export interface PrinterInfo {
  name: string
  isDefault: boolean
}

export type StudyKind = 'recall' | 'exercises' | 'flashcards'

export type LessonStatus = 'known' | 'shaky' | 'new'

export interface LessonEntry {
  concept: string
  status: LessonStatus
  wrong: string
}

export interface LessonParsed {
  entries: LessonEntry[]
  rejected: string[]
}
