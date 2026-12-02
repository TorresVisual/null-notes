import { Extension } from '@tiptap/core'
import type * as app from '../../editor/extensions/CodeLink'

export const CodeLink: typeof app.CodeLink = Extension.create({ name: 'codeLink' })

export const isResolved: typeof app.isResolved = () => false

export const getCodeBacklinks: typeof app.getCodeBacklinks = () => []

export const resolveMissing: typeof app.resolveMissing = async () => {}

export const resolveCodeBacklinks: typeof app.resolveCodeBacklinks = async () => {}
