import { currentHost } from '../host'

export const confirm = (text: string): Promise<boolean> => currentHost().confirm(text)

export const message = (text: string): Promise<void> => currentHost().message(text)
