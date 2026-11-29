import { currentHost } from '../host'
import { reportUnhandled } from '../unhandled'

export async function invoke<T>(command: string, args: Record<string, unknown> = {}): Promise<T> {
  const handler = currentHost().backend[command]
  if (!handler) {
    reportUnhandled(command)
    throw new Error(`'${command}' is not handled by the editor host`)
  }
  return (await handler(args)) as T
}
