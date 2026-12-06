import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { browser, expect } from '@wdio/globals'
import { fixtureWorkspace } from '../fixtureWorkspace.js'
import { fillPromptDialog } from '../promptDialog.js'
import { screenshot } from '../screenshot.js'

describe('creating a course in the app', () => {
  it('creates one from the Courses dialog with AI off', async () => {
    await browser.waitUntil(
      async () =>
        browser.execute(() => {
          const name = document.querySelector('.sidebar-workspace-name')?.textContent
          return !!name && name !== 'Open Workspace' && name !== 'Opening…'
        }),
      { timeout: 15000, timeoutMsg: 'the fixture workspace never finished opening' },
    )
    mkdirSync(join(fixtureWorkspace, 'E2E Seed'), { recursive: true })
    writeFileSync(join(fixtureWorkspace, 'E2E Seed', '.course.json'), '{}')
    await browser.execute(() => {
      const btn = document.querySelector('.sidebar-rail [aria-label="Courses"]')
      if (!(btn instanceof HTMLElement)) throw new Error('no Courses rail button')
      btn.click()
    })
    await browser.waitUntil(async () =>
      browser.execute(() => {
        const btn = Array.from(document.querySelectorAll('.course-overview button')).find((b) => b.textContent === 'New course')
        if (!(btn instanceof HTMLElement)) return false
        btn.click()
        return true
      }),
    )

    const name = `E2E Button ${Date.now()}`
    // Two prompts in a row (name, then language with its default), so the
    // shared helper, which waits for the dialog to close, cannot take them.
    await browser.waitUntil(async () => browser.execute(() => !!document.querySelector('.prompt-dialog-input')))
    await browser.execute((text) => {
      const input = document.querySelector<HTMLInputElement>('.prompt-dialog-input')
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
      setter?.call(input, text)
      input?.dispatchEvent(new Event('input', { bubbles: true }))
    }, name)
    await browser.execute(() => document.querySelector<HTMLElement>('.prompt-dialog-actions button[type="submit"]')?.click())
    await fillPromptDialog('auto')

    await browser.waitUntil(async () =>
      browser.execute((wanted) => {
        const heading = Array.from(document.querySelectorAll('.course-name')).find((h) => h.textContent === wanted)
        heading?.scrollIntoView()
        return !!heading
      }, name),
    )
    expect(readFileSync(join(fixtureWorkspace, name, '.course.json'), 'utf-8')).toContain('"ai": false')
    await screenshot('course-create')
  })
})
