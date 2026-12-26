import { writeSync } from 'node:fs'
import { ServerError } from '@colyseus/core'

type Failure =
  | 'reconnectionRejected'
  | 'uncaughtException'
  | 'unhandledRejection'
  | 'roomSaveFailed'
  | 'invalidRoomCheckpoint'
const errorNames = new Set([
  'ServerError',
  'TypeError',
  'SyntaxError',
  'RangeError',
  'ReferenceError',
  'RuleError',
])

export function logFailure(event: Failure, reason: unknown) {
  try {
    // Messages, arbitrary codes and absolute paths can contain player data.
    const error = reason instanceof Error ? reason : undefined
    const type = error && errorNames.has(error.name) ? error.name : error ? 'Error' : 'Unknown'
    const code: unknown = error instanceof ServerError ? error.code : undefined
    const frames = error?.stack
      ?.split('\n', 16)
      .filter((line) => /^\s+at /.test(line))
      .map((line) => line.match(/\/([\w.-]+\.[cm]?[jt]s:\d+:\d+)\)?$/)?.[1])
      .filter(Boolean)
      .slice(0, 8)
    const entry = {
      time: new Date().toISOString(),
      event,
      type,
      code: code === 'not joined' || typeof code === 'number' ? code : undefined,
      frames,
    }
    writeSync(2, JSON.stringify(entry) + '\n')
  } catch {
    // A logging failure must never cause another rejection or prevent shutdown.
  }
}
