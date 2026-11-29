import { Extension } from '@tiptap/core'
import type * as app from '../../editor/extensions/CodeBlockRun'

export const CodeBlockRun: typeof app.CodeBlockRun = Extension.create({ name: 'codeBlockRun' })
