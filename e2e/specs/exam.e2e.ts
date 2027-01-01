import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { browser, expect } from '@wdio/globals'
import { fixtureWorkspace } from '../fixtureWorkspace.js'

const here = dirname(fileURLToPath(import.meta.url))
const cliExe = resolve(here, '../../src-tauri/cli/target/release/nullnotes.exe')
const appExe = resolve(here, '../../src-tauri/target/debug/null-notes.exe')

function nullnotes(args: string[]) {
  const run = spawnSync(cliExe, [`--workspace=${fixtureWorkspace}`, ...args], {
    encoding: 'utf-8',
    env: { ...process.env, NULLNOTES_APP_EXE: appExe },
  })
  return { status: run.status }
}

async function clickButton(label: string) {
  await browser.waitUntil(
    async () =>
      browser.execute((text) => {
        const btn = Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.trim() === text)
        if (!(btn instanceof HTMLButtonElement) || btn.disabled) return false
        btn.click()
        return true
      }, label),
    { timeout: 10000, timeoutMsg: `no enabled "${label}" button` },
  )
}

async function clickCourseButton(course: string, label: string) {
  await browser.waitUntil(
    async () =>
      browser.execute(
        (name, text) => {
          const pick = Array.from(document.querySelectorAll<HTMLElement>('.course-name')).find((el) => el.textContent === name)
          pick?.click()
          const title = document.querySelector('.course-title')?.textContent
          const section = title === name ? document.querySelector('.course-section') : null
          const btn = Array.from(section?.querySelectorAll('button') ?? []).find((b) => b.textContent?.trim() === text)
          btn?.click()
          return !!btn
        },
        course,
        label,
      ),
    { timeout: 10000, timeoutMsg: `no ${label} button for ${course}` },
  )
}

const exists = (selector: string) => browser.execute((css) => !!document.querySelector(css), selector)

async function waitFor(selector: string) {
  await browser.waitUntil(() => exists(selector), { timeout: 10000, timeoutMsg: `no ${selector}` })
}

describe('mock exam', function () {
  // Each element command waits about 5 s in tauri-service for a Tauri plugin the app does not ship.
  this.timeout(240_000)

  it('builds an exam, sits it, hides the solution until submit and logs the own grade as an exam attempt and opens the report', async () => {
    const courseDir = join(fixtureWorkspace, 'Exam Course')
    rmSync(courseDir, { recursive: true, force: true })
    expect(nullnotes(['course', 'create', '', 'Exam Course']).status).toBe(0)
    expect(nullnotes(['lecture', 'create', 'Exam Course', 'Lecture 01']).status).toBe(0)
    mkdirSync(join(courseDir, 'Study'), { recursive: true })
    writeFileSync(
      join(courseDir, 'Study', 'Halting recall 1.md'),
      '---\ntype: recall\nstatus: approved\ndifficulty: easy\nsource: "[[Lecture 01#s1]]"\n---\n## q1\n\nWhy is halting undecidable?\n\n> [!answer]\n> By diagonalisation.\n',
    )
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

    await clickCourseButton('Exam Course', 'Mock exam')
    await $('input[aria-label="Exam name"]').setValue('mid')
    await $('section[aria-label="New exam"]').$('input[type="checkbox"]').click()
    await $('label=Recall questions').$('input').setValue('1')
    await $('label=Exercises').$('input').setValue('0')
    await clickButton('Build and start')
    await waitFor('textarea[aria-label="Answer 1"]')
    await $('textarea[aria-label="Answer 1"]').setValue('Self-reference breaks it.')
    expect(await exists('[aria-label="Solution 1"]')).toBe(false)

    await clickButton('Submit')
    await waitFor('[aria-label="Solution 1"]')
    await clickButton('Got it')
    await browser.waitUntil(
      () => browser.execute(() => Array.from(document.querySelectorAll('p[role="status"]')).some((p) => p.textContent?.startsWith('Graded 1 of 1'))),
      { timeout: 10000, timeoutMsg: 'the grade never registered' },
    )

    await clickButton('Report')
    await waitFor('section[aria-label="Report"]')
    const report = await $('section[aria-label="Report"]').getText()
    expect(report).toContain('Weak concepts')
    expect(report).toContain('Recurring mistakes')

    const attemptsDir = join(courseDir, '.study', 'attempts')
    const lines = readdirSync(attemptsDir)
      .flatMap((f) => readFileSync(join(attemptsDir, f), 'utf-8').split('\n'))
      .filter(Boolean)
      .map((l) => JSON.parse(l) as { kind: string; answer: string; result: { score: number; by: string } })
    expect(lines).toHaveLength(1)
    expect(lines[0].kind).toBe('exam')
    expect(lines[0].answer).toBe('Self-reference breaks it.')
    expect(lines[0].result).toMatchObject({ score: 1, by: 'self' })
  })
})
