import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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
  return { status: run.status, stderr: run.stderr }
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

describe('recall runner', () => {
  it('reveals a sourced solution and logs the student grade', async () => {
    const courseDir = join(fixtureWorkspace, 'Recall Course')
    rmSync(courseDir, { recursive: true, force: true })
    expect(nullnotes(['course', 'create', '', 'Recall Course']).status).toBe(0)
    mkdirSync(join(courseDir, 'Concepts'), { recursive: true })
    mkdirSync(join(courseDir, 'Study'), { recursive: true })
    writeFileSync(
      join(courseDir, 'Concepts', 'Halting.md'),
      '---\nstatus: approved\nlecture: Lecture 03\nsources:\n  - "[[Lecture 03#s12]]"\n---\n',
    )
    writeFileSync(
      join(courseDir, 'Study', 'Halting recall 1.md'),
      '---\ntype: recall\nconcepts:\n  - "[[Halting]]"\nstatus: approved\n---\n## q1\n\nWhy is halting undecidable?\n\n> [!answer]\n> By diagonalisation.\n',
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
    await browser.waitUntil(
      async () =>
        browser.execute(() => {
          const pick = Array.from(document.querySelectorAll<HTMLElement>('.course-name')).find((el) => el.textContent === 'Recall Course')
          pick?.click()
          const title = document.querySelector('.course-title')?.textContent
          const section = title === 'Recall Course' ? document.querySelector('.course-section') : null
          const btn = Array.from(section?.querySelectorAll('button') ?? []).find((b) => b.textContent?.trim() === 'Practise')
          btn?.click()
          return !!btn
        }),
      { timeout: 10000, timeoutMsg: 'no Practise button for Recall Course' },
    )
    const textarea = await $('textarea[aria-label="Your answer"]')
    await textarea.waitForExist({ timeout: 10000 })
    await textarea.setValue('Self-reference breaks it.')
    await clickButton('Reveal answer')
    const solution = await $('[aria-label="Solution"]')
    await solution.waitForExist({ timeout: 5000 })
    expect(await solution.getText()).toContain('Sources: [[Lecture 03#s12]]')
    await clickButton('Partly')

    const dir = join(courseDir, '.study', 'attempts')
    await browser.waitUntil(async () => existsSync(dir) && readdirSync(dir).length > 0, {
      timeout: 5000,
      timeoutMsg: 'no attempt was logged',
    })
    const lines = readFileSync(join(dir, readdirSync(dir)[0]), 'utf-8').trim().split('\n')
    expect(lines).toHaveLength(1)
    const attempt = JSON.parse(lines[0])
    expect(attempt.item).toBe('Study/Halting recall 1.md#q1')
    expect(attempt.answer).toBe('Self-reference breaks it.')
    expect(attempt.result).toEqual({ score: 0.5, by: 'self' })
  })
})
