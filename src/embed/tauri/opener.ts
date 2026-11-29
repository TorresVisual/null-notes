import { currentHost } from '../host'

export const openUrl = (url: string): Promise<void> => currentHost().openUrl(url)
