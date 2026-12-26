import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { isTestUser, ProfileSchema, usernameKey, type JokerId, type Login, type Session } from '@deveek/protocol'

const lifetime = 90 * 24 * 60 * 60 * 1000
export { isTestUser }
const digest = (key: string) => createHash('sha256').update(key).digest('hex')
const derive = (password: string, salt: string) =>
  new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 32, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 ** 2 }, (error, result) =>
      error ? reject(error) : resolve(result),
    )
  })

// Both databases support ON CONFLICT and RETURNING. A losing first login must
// verify the winner's password, including when upgrading a device-only account.
type Query = (sql: string, ...args: (string | number)[]) => Promise<Record<string, unknown> | undefined>
export function accounts(query: Query) {
  async function accountState(name: string, joker?: JokerId) {
    const key = usernameKey(name)
    const row = joker
      ? await query('UPDATE poker_users SET joker=? WHERE username=? RETURNING joker, is_test', joker, key)
      : await query('SELECT joker, is_test FROM poker_users WHERE username=?', key)
    return {
      joker: ProfileSchema.shape.joker.safeParse(row?.joker).data,
      isTest: Boolean(row?.is_test) || isTestUser(key),
    }
  }
  async function avatar(name: string, joker?: JokerId) {
    return (await accountState(name, joker)).joker
  }
  async function login({ name, password, legacyKey, joker }: Login) {
    const user = usernameKey(name)
    const read = async () =>
      (await query('SELECT key_hash FROM poker_users WHERE username=?', user))?.key_hash as string | undefined
    let stored = await read()
    if (!stored?.startsWith('scrypt-v1:')) {
      if (stored && (!legacyKey || digest(legacyKey) !== stored)) return 'legacy'
      const salt = randomBytes(16).toString('hex')
      const hash = 'scrypt-v1:' + salt + ':' + (await derive(password, salt)).toString('hex')
      const saved = stored
        ? await query(
            'UPDATE poker_users SET key_hash=? WHERE username=? AND key_hash=? RETURNING username',
            hash,
            user,
            stored,
          )
        : await query(
            'INSERT INTO poker_users (username,key_hash,is_test) VALUES (?,?,?) ON CONFLICT DO NOTHING RETURNING username',
            user,
            hash,
            Number(isTestUser(user)),
          )
      stored = saved ? undefined : await read()
      if (!saved && !stored) return 'invalid'
    }
    if (stored) {
      const [version, salt, hash] = stored.split(':')
      if (version !== 'scrypt-v1' || !timingSafeEqual(await derive(password, salt), Buffer.from(hash, 'hex')))
        return 'invalid'
    }
    const token = randomBytes(32).toString('hex')
    await query('DELETE FROM poker_sessions WHERE expires_at<=?', Date.now())
    await query(
      'INSERT INTO poker_sessions (token_hash,username,expires_at) VALUES (?,?,?)',
      digest(token),
      user,
      Date.now() + lifetime,
    )
    const state = await accountState(name, joker)
    return { name, token, joker: state.joker, isTest: state.isTest }
  }
  async function verify({ name, token }: Session) {
    const now = Date.now()
    return !!(await query(
      'UPDATE poker_sessions SET expires_at=? WHERE token_hash=? AND username=? AND expires_at>? RETURNING username',
      now + lifetime,
      digest(token),
      usernameKey(name),
      now,
    ))
  }
  async function logout({ token }: Session) {
    await query('DELETE FROM poker_sessions WHERE token_hash=?', digest(token))
  }
  return { login, verify, logout, avatar, accountState }
}
