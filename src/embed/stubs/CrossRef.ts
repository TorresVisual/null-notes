import { Extension } from '@tiptap/core'
import type * as app from '../../editor/extensions/CrossRef'

export const CrossRef: typeof app.CrossRef = Extension.create({ name: 'crossRef' })
