import { existsSync, readFileSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { browser, expect } from '@wdio/globals'
import { fixtureWorkspace } from '../fixtureWorkspace.js'

const here = dirname(fileURLToPath(import.meta.url))
const cliExe = resolve(here, '../../src-tauri/cli/target/release/nullnotes.exe')
const appExe = resolve(here, '../../src-tauri/target/debug/null-notes.exe')

// Like cli.e2e.ts: run with no other Null Notes open, or the CLI reaches that one.
function nullnotes(args: string[]) {
  const run = spawnSync(cliExe, [`--workspace=${fixtureWorkspace}`, ...args], {
    encoding: 'utf-8',
    env: { ...process.env, NULLNOTES_APP_EXE: appExe },
  })
  return { status: run.status, stdout: run.stdout, stderr: run.stderr }
}

describe('courses', () => {
  it('creates a course and a lecture, and lists the lecture in the overview', async () => {
    const courseDir = join(fixtureWorkspace, 'E2E Course')
    rmSync(courseDir, { recursive: true, force: true })

    expect(nullnotes(['course', 'create', '', 'E2E Course']).status).toBe(0)
    expect(existsSync(join(courseDir, '.course.json'))).toBe(true)

    expect(nullnotes(['lecture', 'create', 'E2E Course', 'Intro to Logic']).status).toBe(0)
    const lecture = readFileSync(join(courseDir, 'Intro to Logic.md'), 'utf-8')
    expect(lecture).toMatch(/^lecture: 1$/m)

    await browser.waitUntil(
      async () =>
        browser.execute(() => {
          const name = document.querySelector('.sidebar-workspace-name')?.textContent
          return !!name && name !== 'Open Workspace' && name !== 'Opening…'
        }),
      { timeout: 15000, timeoutMsg: 'the fixture workspace never finished opening' },
    )
    await browser.execute(() => {
      const btn = document.querySelector('.sidebar-rail [aria-label="Courses"]')
      if (!(btn instanceof HTMLElement)) throw new Error('no Courses rail button')
      btn.click()
    })
    await browser.waitUntil(
      async () =>
        browser.execute(() =>
          Array.from(document.querySelectorAll('.course-lecture')).some((el) =>
            el.textContent?.includes('1 · Intro to Logic'),
          ),
        ),
      { timeout: 10000, timeoutMsg: 'the course overview never listed the new lecture' },
    )
    const heading = await browser.execute(() =>
      Array.from(document.querySelectorAll('.course-name')).map((el) => el.textContent),
    )
    expect(heading).toContain('E2E Course')
  })
})
