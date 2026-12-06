import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { browser, expect } from '@wdio/globals'
import { fixtureWorkspace } from '../fixtureWorkspace.js'
import { screenshot } from '../screenshot.js'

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

async function closeDialog(label: string) {
  await browser.waitUntil(
    async () =>
      browser.execute((name) => {
        const btn = document.querySelector(`button[aria-label="${name}"]`)
        if (!(btn instanceof HTMLButtonElement)) return true
        btn.click()
        return false
      }, label),
    { timeout: 5000, timeoutMsg: `"${label}" never closed` },
  )
}

async function masteryState() {
  await clickCourseButton('Mastery Course', 'Mastery')
  const state = await $('[aria-label="Concept Halting"] .mastery-state')
  await state.waitForExist({ timeout: 10000 })
  const text = await state.getText()
  await closeDialog('Close mastery')
  return text
}

async function practiseOnce() {
  await clickCourseButton('Mastery Course', 'Practise')
  const textarea = await $('textarea[aria-label="Your answer"]')
  await textarea.waitForExist({ timeout: 10000 })
  await textarea.setValue('Self-reference breaks it.')
  await clickButton('Reveal answer')
  await clickButton('Got it')
  await closeDialog('Close practice')
}

async function openCourses() {
  await browser.execute(() => {
    const btn = document.querySelector('.sidebar-rail [aria-label="Courses"]')
    if (!(btn instanceof HTMLElement)) throw new Error('no Courses rail button')
    btn.click()
  })
}

describe('mastery', () => {
  it('moves a concept from Learning to Developing as graded answers pile up', async () => {
    const courseDir = join(fixtureWorkspace, 'Mastery Course')
    rmSync(courseDir, { recursive: true, force: true })
    expect(nullnotes(['course', 'create', '', 'Mastery Course']).status).toBe(0)
    mkdirSync(join(courseDir, 'Concepts'), { recursive: true })
    mkdirSync(join(courseDir, 'Study'), { recursive: true })
    writeFileSync(
      join(courseDir, 'Concepts', 'Halting.md'),
      '---\nstatus: approved\nlecture: "[[Lecture 03]]"\nsources:\n  - "[[Lecture 03#s12]]"\n---\n',
    )
    writeFileSync(
      join(courseDir, 'Study', 'Halting recall 1.md'),
      '---\ntype: recall\nconcepts:\n  - "[[Halting]]"\nsource: "[[Lecture 03#s12]]"\nstatus: approved\n---\n## q1\n\nWhy is halting undecidable?\n\n> [!answer]\n> By diagonalisation.\n',
    )

    await browser.waitUntil(
      async () =>
        browser.execute(() => {
          const name = document.querySelector('.sidebar-workspace-name')?.textContent
          return !!name && name !== 'Open Workspace' && name !== 'Opening…'
        }),
      { timeout: 15000, timeoutMsg: 'the fixture workspace never finished opening' },
    )
    await openCourses()

    await practiseOnce()
    expect(await masteryState()).toBe('Learning · 1 point on 1 day')

    await practiseOnce()
    expect(await masteryState()).toBe('Developing · 2 points on 1 day')

    await browser.execute(() => {
      const btn = document.querySelector('.sidebar-rail [aria-label="Settings"]')
      if (!(btn instanceof HTMLElement)) throw new Error('no Settings rail button')
      btn.click()
    })
    await clickButton('Tools')
    const toggle = await $('//label[contains(., "Levels, XP and boss fights")]//input')
    await toggle.waitForExist({ timeout: 10000 })
    await toggle.scrollIntoView()
    await screenshot('mastery-game-setting')
    await toggle.click()
    await closeDialog('Close settings')
    await openCourses()

    await clickCourseButton('Mastery Course', 'Mastery')
    await $('[aria-label="Concept Halting"]').waitForExist({ timeout: 10000 })
    expect(await $('[aria-label="Progress"]').isExisting()).toBe(false)
    await closeDialog('Close mastery')
    rmSync(join(fixtureWorkspace, '.study.json'))

    await clickCourseButton('Mastery Course', 'Mastery')
    await $('[aria-label="Boss fights"]').waitForExist({ timeout: 10000 })
    await $('[aria-label="Boss fights"]').scrollIntoView()
    await screenshot('mastery-lecture-level')
    await clickButton('Fight Lecture 03')
    await $('textarea[aria-label="Answer 1"]').waitForExist({ timeout: 10000 })
    await screenshot('mastery-boss-fight')
  })
})
