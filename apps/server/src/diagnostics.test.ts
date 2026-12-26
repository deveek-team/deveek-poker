import { spawnSync } from 'node:child_process'
import { expect, it } from 'vitest'

it.each(['uncaughtException', 'unhandledRejection'])(
  'logs %s before shutdown without exposing the message',
  (event) => {
    // Exercise the production Colyseus shutdown handler in a disposable process.
    const result = spawnSync(
      process.execPath,
      [
        '--import',
        'tsx',
        '--input-type=module',
        '-e',
        `
    import { ServerError } from '@colyseus/core'
    import './src/main.ts'
    const error = new ServerError(4202, 'session-secret')
    error.stack += '\\n    at callback (/private/identity/room.ts:123:4)'
    setImmediate(() => {
      if (process.argv[1] === 'unhandledRejection') void Promise.reject(error)
      else throw error
    })
  `,
        event,
      ],
      {
        cwd: 'apps/server',
        env: {
          ...process.env,
          NODE_ENV: 'production',
          PORT: '0',
          HOST: '127.0.0.1',
          POKER_DB: ':memory:',
          DATABASE_URL: '',
        },
        encoding: 'utf8',
        timeout: 10000,
      },
    )
    expect(result.error).toBeUndefined()
    expect(result.status).toBe(1)
    const entries = result.stderr
      .split('\n')
      .filter((line) => line.startsWith('{'))
      .map((line) => JSON.parse(line))
    expect(entries).toMatchObject([
      { event, type: 'ServerError', code: 4202, frames: expect.arrayContaining(['room.ts:123:4']) },
    ])
    expect(result.stderr).not.toMatch(/session-secret|private\/identity/)
  },
)
