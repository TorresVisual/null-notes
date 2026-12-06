import { useEffect, useState } from 'react'
import { normaliseLanguage } from '../lib/spellTokens'
import {
  ArrowLeft,
  GitBranch,
  Info,
  Keyboard,
  Layers,
  SlidersHorizontal,
  SpellCheck,
  SquarePen,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react'
import { confirm, message } from '@tauri-apps/plugin-dialog'
import { useSettingsStore, DEFAULT_SETTINGS } from '../store/settings'
import { useSettingsNavStore, type SectionId } from '../store/settingsNav'
import { useWorkspaceStore } from '../store/workspace'
import { useGitConfig } from '../hooks/useGitConfig'
import { refreshTree } from '../hooks/useWorkspace'
import { api } from '../lib/tauri'
import { failure } from '../lib/failure'
import { isMobile } from '../lib/platform'
import { settingsSummary } from '../lib/settingsSummary'
import { Dialog, DialogContent, DialogTitle } from './ui/dialog'
import { AboutSettings } from './AboutSettings'
import { ErrorLogDialog } from './ErrorLogDialog'
import { KeymapSettings } from './KeymapSettings'
import { MobileSettingsList } from './MobileSettingsList'
import { NumberControl } from './NumberControl'
import { ToolbarSettings } from './ToolbarSettings'
import { COMMANDS } from '../lib/keymap'
import { availableActions } from './CommandPalette'

interface SettingsPanelProps {
  onClose: () => void
}

const SECTIONS: { id: SectionId; label: string; Icon: LucideIcon }[] = [
  { id: 'editor', label: 'Editor', Icon: SquarePen },
  { id: 'writing', label: 'Writing', Icon: SpellCheck },
  { id: 'tools', label: 'Tools', Icon: Wrench },
  { id: 'shortcuts', label: 'Shortcuts', Icon: Keyboard },
  { id: 'git', label: 'Git', Icon: GitBranch },
  { id: 'about', label: 'About', Icon: Info },
]

// Tools splits in two on a phone: running code, the editor and terminal launchers and the CLI
// pipe don't exist there, and what's left is two small topics. Shortcuts has no keyboard to serve.
const MOBILE_SECTIONS: typeof SECTIONS = [
  { id: 'editor', label: 'Editor', Icon: SquarePen },
  { id: 'writing', label: 'Writing', Icon: SpellCheck },
  { id: 'flashcards', label: 'Flashcards', Icon: Layers },
  { id: 'git', label: 'Git', Icon: GitBranch },
  { id: 'advanced', label: 'Advanced', Icon: SlidersHorizontal },
  { id: 'about', label: 'About', Icon: Info },
]

const pullDownChoices = [
  ...COMMANDS.filter((c) => c.id === 'command-palette'),
  ...availableActions({ hasWorkspace: true, hasNote: true, repoMode: true }),
]

function clampNumber(raw: number, min: number, max: number): number {
  if (Number.isNaN(raw)) return min
  return Math.min(max, Math.max(min, raw))
}

export function SettingsPanel({ onClose }: SettingsPanelProps) {
  const settings = useSettingsStore((s) => s.settings)
  const setSettings = useSettingsStore((s) => s.setSettings)
  const workspacePath = useWorkspaceStore((s) => s.path)
  const repoMode = useWorkspaceStore((s) => s.repoMode)
  const gitAutoCommit = useWorkspaceStore((s) => s.git.autoCommit)
  const gitIdleMinutes = useWorkspaceStore((s) => s.git.idleMinutes)
  const gitSkipHooks = useWorkspaceStore((s) => s.git.skipHooks)
  const gitAutoPush = useWorkspaceStore((s) => s.git.autoPush)
  const gitAllowCodeRepoPush = useWorkspaceStore((s) => s.git.allowCodeRepoPush)
  const { updateGit } = useGitConfig()
  const [error, setError] = useState<string | null>(null)
  const [showErrorLog, setShowErrorLog] = useState(false)
  const mobile = isMobile()
  const [localSection, setLocalSection] = useState<SectionId>('editor')
  const navSection = useSettingsNavStore((s) => s.section)
  const setNavSection = useSettingsNavStore((s) => s.setSection)
  const [fsrsRetention, setFsrsRetention] = useState<number | null>(null)
  const [gamification, setGamification] = useState(true)
  useEffect(() => {
    if (!workspacePath) return
    void api.course.getGamification(workspacePath).then(setGamification)
  }, [workspacePath])
  useEffect(() => {
    if (!mobile) return
    return () => setNavSection(null)
  }, [mobile, setNavSection])
  useEffect(() => {
    if (!workspacePath) return
    void api.scheduler.get(workspacePath).then((s) => setFsrsRetention(s.scheduler === 'fsrs' ? s.retention : null))
  }, [workspacePath])
  const updateScheduler = (fsrs: boolean, retention: number) => {
    if (!workspacePath) return
    setFsrsRetention(fsrs ? retention : null)
    void api.scheduler.set(workspacePath, fsrs, retention)
  }
  const hasGit = mobile ? Boolean(repoMode) : Boolean(workspacePath && repoMode === null) || Boolean(repoMode)
  const sections = (mobile ? MOBILE_SECTIONS : SECTIONS).filter((s) => s.id !== 'git' || hasGit)
  const section = mobile ? navSection : localSection
  const currentId: SectionId = section !== null && sections.some((s) => s.id === section) ? section : 'editor'
  const showList = mobile && section === null
  const inTools = currentId === 'tools'
  const showAdvanced = inTools || currentId === 'advanced'
  const showFlashcards = inTools || currentId === 'flashcards'
  const selectSection = mobile ? setNavSection : setLocalSection

  async function resetToDefaults() {
    const proceed = await confirm('Reset every setting on this page to its default value?')
    if (proceed) await update(DEFAULT_SETTINGS)
  }

  async function update(patch: Partial<typeof settings>) {
    const next = { ...settings, ...patch }
    setSettings(next)
    try {
      await api.settings.save(next)
      setError(null)
    } catch (e) {
      setError(failure('save settings', e))
    }
  }

  return (
    <>
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="settings-panel settings-panel--lg" showCloseButton={false}>
        {showList && (
          <MobileSettingsList
            sections={sections.map((s) => ({
              ...s,
              summary: settingsSummary(s.id, { settings, fsrsRetention, gitAutoCommit }),
            }))}
            onSelect={selectSection}
            onReset={() => void resetToDefaults()}
            onClose={onClose}
          />
        )}
        {!mobile && (
        <nav className="settings-nav" aria-label="Settings sections">
          <DialogTitle asChild>
            <h2>Settings</h2>
          </DialogTitle>
          {sections.map(({ id, label, Icon }) => (
            <button
              key={id}
              className={`settings-nav-item${id === currentId ? ' is-active' : ''}`}
              aria-current={id === currentId ? 'page' : undefined}
              onClick={() => selectSection(id)}
            >
              <Icon size={15} />
              {label}
            </button>
          ))}
          <button className="settings-reset settings-nav-reset" onClick={() => void resetToDefaults()}>
            Reset to defaults
          </button>
        </nav>
        )}

        {!showList && (
        <div className="settings-content">
        {mobile ? (
          <header className="mobile-topbar">
            <button className="mobile-topbar-back" onClick={() => setNavSection(null)} aria-label="Back to settings">
              <ArrowLeft size={20} />
            </button>
            <DialogTitle asChild>
              <h2 className="mobile-topbar-title">{sections.find((s) => s.id === currentId)?.label}</h2>
            </DialogTitle>
          </header>
        ) : (
        <div className="settings-panel-header">
          <h3>{sections.find((s) => s.id === currentId)?.label}</h3>
          <button className="settings-panel-close" onClick={onClose} aria-label="Close settings" title="Close settings">
            <X size={16} />
          </button>
        </div>
        )}

        <div className="settings-panel-body">
          {currentId === 'editor' && (
          <>
          <div className="settings-card">
            <label className="settings-row">
              <span>
                Autosave delay
                <small>How long to wait after you stop typing before writing to disk.</small>
              </span>
              <span className="settings-row-control">
                <input
                  type="number"
                  min={100}
                  max={5000}
                  step={100}
                  value={settings.autosaveDebounceMs}
                  onChange={(e) =>
                    void update({ autosaveDebounceMs: clampNumber(Number(e.target.value), 100, 5000) })
                  }
                />
                <span className="settings-unit">ms</span>
              </span>
            </label>

            {!mobile && (
            <label className="settings-row">
              <span>
                Editor width
                <small>Maximum width of the note column.</small>
              </span>
              <span className="settings-row-control">
                <input
                  type="number"
                  min={480}
                  max={1600}
                  step={20}
                  value={settings.editorMaxWidthPx}
                  onChange={(e) =>
                    void update({ editorMaxWidthPx: clampNumber(Number(e.target.value), 480, 1600) })
                  }
                />
                <span className="settings-unit">px</span>
              </span>
            </label>
            )}

            <label className="settings-row">
              <span>
                Text size
                <small>Base size of note text; headings, lists and tables scale with it.</small>
              </span>
              <span className="settings-row-control">
                <NumberControl
                  label="Text size"
                  min={12}
                  max={28}
                  step={1}
                  value={settings.proseFontSizePx}
                  onChange={(v) => void update({ proseFontSizePx: clampNumber(v, 12, 28) })}
                />
                <span className="settings-unit">px</span>
              </span>
            </label>

            <label className="settings-row">
              <span>
                Line spacing
                <small>Line height of note text, as a multiple of its size.</small>
              </span>
              <span className="settings-row-control">
                <NumberControl
                  label="Line spacing"
                  min={1.0}
                  max={2.4}
                  step={0.1}
                  value={settings.proseLineHeight}
                  onChange={(v) => void update({ proseLineHeight: clampNumber(v, 1.0, 2.4) })}
                />
              </span>
            </label>

            {mobile && (
            <label className="settings-row">
              <span>
                Pull down
                <small>The command a pull-down from the top of a note or Home runs.</small>
              </span>
              <span className="settings-row-control">
                <select
                  value={settings.pullDownCommand}
                  onChange={(e) => void update({ pullDownCommand: e.target.value })}
                >
                  <option value="">Off</option>
                  {pullDownChoices.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </span>
            </label>
            )}

            {mobile && (
              <ToolbarSettings saved={settings.mobileToolbar} onChange={(mobileToolbar) => void update({ mobileToolbar })} />
            )}

            {!mobile && (
            <label className="settings-row">
              <span>
                Zoom
                <small>Scales the whole app. Ctrl+= / Ctrl+- / Ctrl+0 to zoom in, out or reset.</small>
              </span>
              <span className="settings-row-control">
                <input
                  type="number"
                  min={50}
                  max={200}
                  step={10}
                  value={settings.uiZoomPct}
                  onChange={(e) =>
                    void update({ uiZoomPct: clampNumber(Number(e.target.value), 50, 200) })
                  }
                />
                <span className="settings-unit">%</span>
              </span>
            </label>
            )}
          </div>

          <h4 className="settings-group-title">Code blocks</h4>
          <div className="settings-card">
            {!mobile && (
            <label className="settings-row">
              <span>
                Code block indent
                <small>What a Tab keypress inserts in a code block.</small>
              </span>
              <span className="settings-row-control">
                <select
                  value={settings.codeIndentChar}
                  onChange={(e) => void update({ codeIndentChar: e.target.value as 'space' | 'tab' })}
                >
                  <option value="space">Spaces</option>
                  <option value="tab">Tab</option>
                </select>
                {settings.codeIndentChar === 'space' && (
                  <input
                    type="number"
                    min={1}
                    max={8}
                    step={1}
                    value={settings.codeIndentWidth}
                    onChange={(e) =>
                      void update({ codeIndentWidth: clampNumber(Number(e.target.value), 1, 8) })
                    }
                  />
                )}
              </span>
            </label>
            )}

            <label className="settings-row">
              <span>
                Code block theme
                <small>Syntax-highlight color palette.</small>
              </span>
              <span className="settings-row-control">
                <select
                  value={settings.codeTheme}
                  onChange={(e) => void update({ codeTheme: e.target.value as 'material-ocean' | 'one-dark' })}
                >
                  <option value="material-ocean">Material Ocean</option>
                  <option value="one-dark">One Dark</option>
                </select>
              </span>
            </label>

            <label className="settings-row">
              <span>
                Code block font size
                <small>Independent of the editor&apos;s own text size above.</small>
              </span>
              <span className="settings-row-control">
                <NumberControl
                  label="Code block font size"
                  min={10}
                  max={24}
                  step={1}
                  value={settings.codeFontSizePx}
                  onChange={(v) => void update({ codeFontSizePx: clampNumber(v, 10, 24) })}
                />
                <span className="settings-unit">px</span>
              </span>
            </label>
          </div>
          </>
          )}

          {currentId === 'writing' && (
          <div className="settings-card">
            <label className="settings-row">
              <span>
                Spellcheck
                <small>Underline misspelled words in prose. Code, maths, diagrams, tags and link targets are never checked.</small>
              </span>
              <span className="settings-row-control">
                <input
                  type="checkbox"
                  checked={settings.spellcheck}
                  onChange={(e) => void update({ spellcheck: e.target.checked })}
                />
              </span>
            </label>

            <label className="settings-row">
              <span>
                Default language
                <small>
                  For notes without a <code>lang</code> property. Switch a single note with the DE/EN chip at the
                  bottom of the editor.
                </small>
              </span>
              <span className="settings-row-control">
                <select
                  value={normaliseLanguage(settings.spellcheckLanguage) ?? 'en'}
                  onChange={(e) => void update({ spellcheckLanguage: e.target.value })}
                >
                  <option value="de">Deutsch</option>
                  <option value="en">English</option>
                </select>
              </span>
            </label>

            <label className="settings-row">
              <span>
                Personal dictionary
                <small>One word per line. Add words from the right-click menu on a squiggle.</small>
              </span>
              <span className="settings-row-control">
                <textarea
                  className="settings-words"
                  spellCheck={false}
                  defaultValue={settings.spellcheckWords.join('\n')}
                  onBlur={(e) =>
                    void update({ spellcheckWords: e.target.value.split('\n').map((w) => w.trim()).filter(Boolean) })
                  }
                />
              </span>
            </label>
          </div>
          )}

          {(showAdvanced || showFlashcards) && (
          <>
          {showAdvanced && (
          <div className="settings-card">
            {!mobile && (
            <label className="settings-row">
              <span>
                Editor command
                <small>
                  Launched when you click a <code>src/main.rs:58</code> link. <code>{'{file}'}</code> and{' '}
                  <code>{'{line}'}</code> are filled in; run without a shell. Detected on first load.
                </small>
              </span>
              <span className="settings-row-control">
                <input
                  type="text"
                  className="settings-text settings-text-wide"
                  value={settings.editorCommand}
                  onChange={(e) => void update({ editorCommand: e.target.value })}
                />
              </span>
            </label>
            )}

            {!mobile && (
            <label className="settings-row">
              <span>
                Terminal shell
                <small>
                  Spawned by the terminal pane (<code>Ctrl `</code>), rooted at the workspace. Detected on
                  first load.
                </small>
              </span>
              <span className="settings-row-control">
                <input
                  type="text"
                  className="settings-text settings-text-wide"
                  value={settings.terminalShell}
                  onChange={(e) => void update({ terminalShell: e.target.value })}
                />
              </span>
            </label>
            )}

            <label className="settings-row">
              <span>
                Hidden folders to show
                <small>
                  Folders starting with <code>.</code> are skipped unless listed here, comma-separated, e.g.{' '}
                  <code>.null</code>. Stored on this machine only.
                </small>
              </span>
              <span className="settings-row-control">
                <input
                  type="text"
                  className="settings-text settings-text-wide"
                  defaultValue={settings.shownDotFolders.join(', ')}
                  onBlur={(e) => {
                    const shownDotFolders = e.target.value
                      .split(',')
                      .map((name) => name.trim())
                      .filter((name) => name.startsWith('.'))
                    void update({ shownDotFolders }).then(refreshTree)
                  }}
                />
              </span>
            </label>

            <label className="settings-row">
              <span>
                Map tile URL
                <small>
                  Raster tiles for the map layout of a base, with <code>{'{z}'}</code>, <code>{'{x}'}</code> and{' '}
                  <code>{'{y}'}</code>. The default is the public OpenStreetMap server; offline, pins show on a blank map.
                </small>
              </span>
              <span className="settings-row-control">
                <input
                  type="text"
                  className="settings-text settings-text-wide"
                  value={settings.mapTileUrl}
                  onChange={(e) => void update({ mapTileUrl: e.target.value.trim() })}
                />
              </span>
            </label>

            {!mobile && (
            <label className="settings-row">
              <span>
                Python command
                <small>
                  Runs a <code>python</code> code block&apos;s Run button. No shell, no sandbox — same trust
                  level as typing it into the terminal. Detected on first load.
                </small>
              </span>
              <span className="settings-row-control">
                <input
                  type="text"
                  className="settings-text settings-text-wide"
                  value={settings.pythonCommand}
                  onChange={(e) => void update({ pythonCommand: e.target.value })}
                />
              </span>
            </label>
            )}

            {!mobile && (
            <label className="settings-row">
              <span>
                C++ compiler command
                <small>
                  Compiles a <code>cpp</code> code block before running it. MSVC (<code>cl.exe</code>) isn&apos;t
                  detected. Detected on first load.
                </small>
              </span>
              <span className="settings-row-control">
                <input
                  type="text"
                  className="settings-text settings-text-wide"
                  value={settings.cppCompilerCommand}
                  onChange={(e) => void update({ cppCompilerCommand: e.target.value })}
                />
              </span>
            </label>
            )}

            {!mobile && (
            <label className="settings-row">
              <span>
                Run timeout (seconds)
                <small>A running code block is killed automatically after this many seconds.</small>
              </span>
              <span className="settings-row-control">
                <input
                  type="number"
                  min={1}
                  className="settings-text"
                  value={settings.codeRunTimeoutSecs}
                  onChange={(e) => void update({ codeRunTimeoutSecs: Number(e.target.value) || 1 })}
                />
              </span>
            </label>
            )}

          </div>
          )}

          {showFlashcards && workspacePath && (
            <>
              {!mobile && <h4 className="settings-group-title">Flashcards</h4>}
              <div className="settings-card">
                <label className="settings-row">
                  <span>
                    Scheduler
                    <small>
                      Applies to this workspace and syncs with it. Switching keeps every card&apos;s due date; the new
                      scheduler takes over when a card is next graded.
                    </small>
                  </span>
                  <span className="settings-row-control">
                    <select
                      value={fsrsRetention === null ? 'sm2' : 'fsrs'}
                      onChange={(e) => updateScheduler(e.target.value === 'fsrs', fsrsRetention ?? 0.9)}
                    >
                      <option value="sm2">SM-2</option>
                      <option value="fsrs">FSRS</option>
                    </select>
                  </span>
                </label>
                {fsrsRetention !== null && (
                  <label className="settings-row">
                    <span>
                      Desired retention
                      <small>Chance of recalling a card when it comes due. Higher means more reviews.</small>
                    </span>
                    <span className="settings-row-control">
                      <input
                        type="number"
                        min={0.7}
                        max={0.97}
                        step={0.01}
                        value={fsrsRetention}
                        onChange={(e) => updateScheduler(true, clampNumber(e.target.valueAsNumber, 0.7, 0.97))}
                      />
                    </span>
                  </label>
                )}
              </div>
              {!mobile && (
                <>
                  <h4 className="settings-group-title">Study</h4>
                  <div className="settings-card">
                    <label className="settings-row">
                      <span>
                        Levels, XP and boss fights
                        <small>
                          Applies to this workspace and syncs with it. A course&apos;s own <code>gamification</code>{' '}
                          setting wins.
                        </small>
                      </span>
                      <span className="settings-row-control">
                        <input
                          type="checkbox"
                          checked={gamification}
                          onChange={(e) => {
                            setGamification(e.target.checked)
                            void api.course.setGamification(workspacePath, e.target.checked)
                          }}
                        />
                      </span>
                    </label>
                  </div>
                </>
              )}
            </>
          )}

          {inTools && (
          <>
          <h4 className="settings-group-title">Command line</h4>
          <div className="settings-card">
            <label className="settings-row">
              <span>
                Allow CLI access
                <small>
                  Lets the <code>nullnotes</code> command read and edit your notes while the app runs. Applies on
                  next launch.
                </small>
              </span>
              <span className="settings-row-control">
                <input
                  type="checkbox"
                  checked={settings.cliAccess}
                  onChange={(e) => void update({ cliAccess: e.target.checked })}
                />
              </span>
            </label>
          </div>

          </>
          )}

          {showAdvanced && (
          <>
          <h4 className="settings-group-title">Diagnostics</h4>
          <div className="settings-card">
            <label className="settings-row">
              <span>
                Error log
                <small>Errors captured from this app, kept on this machine for later triage.</small>
              </span>
              <span className="settings-row-control">
                <button className="dialog-action" onClick={() => setShowErrorLog(true)}>
                  View error log
                </button>
              </span>
            </label>
          </div>
          </>
          )}
          </>
          )}

          {currentId === 'shortcuts' && (
            <KeymapSettings overrides={settings.keymap} onChange={(keymap) => void update({ keymap })} />
          )}

          {currentId === 'git' && (
            <div className="settings-card">
              {!mobile && repoMode === null && workspacePath && (
                <div className="settings-row">
                  <span>
                    This workspace isn&apos;t a Git repository yet
                    <small>
                      Turn it into one — private by default if you have the GitHub CLI installed, local-only
                      otherwise.
                    </small>
                  </span>
                  <button
                    className="dialog-action"
                    onClick={() => {
                      void (async () => {
                        const proceed = await confirm(`Initialize a Git repository in ${workspacePath}?`)
                        if (!proceed) return
                        const wantsRemote = await confirm(
                          'Also create a private GitHub remote via `gh`? (Cancel = local-only)',
                        )
                        const outcome = await api.git.initNotesRepo(workspacePath, wantsRemote)
                        if (outcome.kind === 'initializedLocalOnly') {
                          await message(`Repo created locally. To add a remote later:\n${outcome.remoteAddCommand}`)
                        }
                        useWorkspaceStore.getState().setRepoMode('notesOnly')
                      })()
                    }}
                  >
                    Initialize Git repo
                  </button>
                </div>
              )}

              {repoMode && (
                <label className="settings-row">
                  <span>
                    Auto-commit this workspace
                    <small>
                      {repoMode === 'notesOnly'
                        ? 'This workspace is its own Git repository.'
                        : repoMode === 'notesMonorepo'
                          ? 'This repository holds nothing but sibling note workspaces — auto-commit stays scoped to this one, and auto-push works here too.'
                          : 'This workspace sits inside a larger code repository — auto-commit only ever touches note paths, and never auto-pushes here.'}{' '}
                      Machine-local, not synced with the notes.
                    </small>
                  </span>
                  <span className="settings-row-control">
                    <input
                      type="checkbox"
                      checked={gitAutoCommit}
                      onChange={(e) => void updateGit({ prompted: true, autoCommit: e.target.checked })}
                    />
                  </span>
                </label>
              )}

              {repoMode && gitAutoCommit && (
                <>
                  <label className="settings-row">
                    <span>
                      Auto-commit idle window
                      <small>Minutes of no note activity before a pending batch is committed.</small>
                    </span>
                    <span className="settings-row-control">
                      <input
                        type="number"
                        min={1}
                        max={120}
                        value={gitIdleMinutes}
                        onChange={(e) =>
                          void updateGit({ idleMinutes: clampNumber(Number(e.target.value), 1, 120) })
                        }
                      />
                      <span className="settings-unit">min</span>
                    </span>
                  </label>

                  {!mobile && (
                  <label className="settings-row">
                    <span>
                      Skip commit hooks
                      <small>
                        Run without <code>pre-commit</code>/<code>commit-msg</code> hooks. Off by default — a
                        failing hook aborts the auto-commit instead.
                      </small>
                    </span>
                    <span className="settings-row-control">
                      <input
                        type="checkbox"
                        checked={gitSkipHooks}
                        onChange={(e) => void updateGit({ skipHooks: e.target.checked })}
                      />
                    </span>
                  </label>
                  )}

                  {(repoMode === 'notesOnly' || repoMode === 'notesMonorepo') && (
                    <label className="settings-row">
                      <span>
                        Push after commit
                        <small>
                          {repoMode === 'notesMonorepo'
                            ? 'This repo holds nothing but sibling note workspaces, so it gets the same push treatment as a notes-only repo.'
                            : 'Only ever applies to a notes-only repo.'}{' '}
                          A shared code repo never auto-pushes unless you explicitly allow it below.
                        </small>
                      </span>
                      <span className="settings-row-control">
                        <input
                          type="checkbox"
                          checked={gitAutoPush}
                          onChange={(e) => void updateGit({ autoPush: e.target.checked })}
                        />
                      </span>
                    </label>
                  )}

                  {repoMode === 'codeRepo' && (
                    <>
                      <label className="settings-row">
                        <span>
                          Allow pushing this workspace
                          <small>
                            This pushes directly into a shared repository other people may read the log
                            of — off by default for exactly that reason. Only enable it if you&apos;re
                            sure this repo is yours to push to.
                          </small>
                        </span>
                        <span className="settings-row-control">
                          <input
                            type="checkbox"
                            checked={gitAllowCodeRepoPush}
                            onChange={(e) => {
                              if (!e.target.checked) {
                                void updateGit({ allowCodeRepoPush: false })
                                return
                              }
                              void (async () => {
                                const proceed = await confirm(
                                  'This will push commits directly into a shared repository other people may read the log of. Allow auto-push for this workspace?',
                                )
                                if (proceed) await updateGit({ allowCodeRepoPush: true })
                              })()
                            }}
                          />
                        </span>
                      </label>

                      {gitAllowCodeRepoPush && (
                        <label className="settings-row">
                          <span>
                            Push after commit
                            <small>Now allowed for this workspace — push after each auto-commit.</small>
                          </span>
                          <span className="settings-row-control">
                            <input
                              type="checkbox"
                              checked={gitAutoPush}
                              onChange={(e) => void updateGit({ autoPush: e.target.checked })}
                            />
                          </span>
                        </label>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
          )}

          {currentId === 'about' && <AboutSettings />}

          {error && <p className="settings-error">{error}</p>}
        </div>
        </div>
        )}
      </DialogContent>
    </Dialog>
    {showErrorLog && <ErrorLogDialog onClose={() => setShowErrorLog(false)} />}
    </>
  )
}
