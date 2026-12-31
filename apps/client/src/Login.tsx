import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { Eye, EyeOff, LogIn, Server } from 'lucide-react'
import {
  DEFAULT_JOKER, LoginSchema, ProfileSchema, SessionProfileSchema, SessionSchema, SessionStatusSchema,
  usernameKey, type JokerId, type Session,
} from '@deveek/protocol'
import { account, endpoint, parseEndpoint } from './network'
import { Avatar, Modal, Picker, Tool } from './common'
import { SettingsTools, type PreferenceProps } from './SettingsTools'
import './login.css'

const LazySettings = lazy(() => import('./Settings').then((m) => ({ default: m.Settings })))
const LazyServerForm = lazy(() => import('./Settings').then((m) => ({ default: m.ServerForm })))

const server = endpoint()
const sessionKey = 'poker-session:' + server
function read(key: string) {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null')
  } catch {
    return null
  }
}
const legacy = ProfileSchema.safeParse(read('poker-profile')).data
const avatarKey = (name: string) => account(name) + ':joker'
export function cachedAvatar(name: string) {
  const cached = read(avatarKey(name))
  const joker = ProfileSchema.shape.joker.safeParse(cached?.joker ?? cached).data
  // Older versions automatically wrote Lulu even when no portrait was chosen.
  if (joker && cached !== 'lulu') return joker
  return legacy && usernameKey(legacy.name) === usernameKey(name) ? legacy.joker : DEFAULT_JOKER
}
function pendingAvatar(name: string) {
  const cached = read(avatarKey(name))
  return cached?.pending ? ProfileSchema.shape.joker.safeParse(cached.joker).data : undefined
}
function cacheAvatar(name: string, joker: JokerId, pending = false) {
  localStorage.setItem(avatarKey(name), JSON.stringify({ joker, pending }))
}
export async function saveAvatar(session: Session, joker: JokerId) {
  cacheAvatar(session.name, joker, true)
  const response = await request('/session', { ...session, joker })
  if (!response.ok) throw new Error()
  if (pendingAvatar(session.name) === joker) cacheAvatar(session.name, joker)
}

async function request(path: string, data: unknown) {
  return fetch(parseEndpoint(server) + '/identity' + path, {
    method: 'POST',
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(6000),
    keepalive: path === '/logout',
  })
}

export function AccountGate({ children, ...preferences }: PreferenceProps & {
  children: (session: Session, logout: () => void, syncedJoker?: JokerId) => ReactNode
}) {
  const [session, setSession] = useState<Session | undefined>(() => SessionSchema.safeParse(read(sessionKey)).data)
  const [syncedJoker, setSyncedJoker] = useState<JokerId | undefined>()
  useEffect(() => {
    let cancelled = false
    const saved = SessionSchema.safeParse(read(sessionKey)).data
    async function restore() {
      if (!saved) return
      try {
        const response = await request('/session', { ...saved, joker: pendingAvatar(saved.name) })
        if (cancelled) return
        if (response.status === 401 || response.status === 400) {
          localStorage.removeItem(sessionKey)
          sessionStorage.removeItem(account(saved.name) + ':seat')
          setSession((current) => (current?.token === saved.token ? undefined : current))
          return
        }
        if (response.status === 200) {
          const status = SessionStatusSchema.parse(await response.json())
          if (cancelled) return
          if (status.joker) {
            cacheAvatar(saved.name, status.joker)
            setSyncedJoker(status.joker)
          }
          if (status.isTest !== undefined && status.isTest !== saved.isTest) {
            const next = { ...saved, isTest: status.isTest }
            localStorage.setItem(sessionKey, JSON.stringify(next))
            setSession((current) => (current?.token === saved.token ? next : current))
          }
        }
      } catch {
        // Cached practice remains available offline. Online rooms always verify the token.
      }
    }
    void restore()
    const changed = (event: StorageEvent) => {
      if (event.key === sessionKey || event.key === 'poker-server' || event.key === null) location.reload()
    }
    window.addEventListener('storage', changed)
    return () => {
      cancelled = true
      window.removeEventListener('storage', changed)
    }
  }, [])
  if (!session)
    return <LoginForm {...preferences} onLogin={(next) => { setSyncedJoker(undefined); setSession(next) }} />
  return children(session, () => {
    localStorage.removeItem(sessionKey)
    sessionStorage.removeItem(account(session.name) + ':seat')
    void request('/logout', session).catch(() => {})
    setSyncedJoker(undefined)
    setSession(undefined)
  }, syncedJoker)
}

function LoginForm({ onLogin, prefs, change }: PreferenceProps & { onLogin: (session: Session) => void }) {
  const [name, setName] = useState(legacy?.name ?? '')
  const [password, setPassword] = useState('')
  const [visible, reveal] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [settings, showSettings] = useState<'server' | 'game' | undefined>(server ? undefined : 'server')
  const [picking, setPicking] = useState(false)
  const [selected, select] = useState<JokerId>()
  const joker = selected ?? cachedAvatar(name)
  async function submit() {
    if (busy) return
    if (!server) return showSettings('server')
    const parsed = LoginSchema.safeParse({ name, password })
    if (!parsed.success) {
      setError(
        parsed.error.issues[0].path[0] === 'name'
          ? '请输入 1 到 12 个字的有效用户名'
          : '请输入密码，不能全为空格',
      )
      return
    }
    const key = account(name)
    const legacyKey = localStorage.getItem(key) ?? undefined
    setBusy(true)
    setError('')
    try {
      const response = await request('', { ...parsed.data, legacyKey, joker: selected ?? pendingAvatar(name) })
      if (response.status === 401) return setError('密码错误，请重试')
      if (response.status === 409) return setError('请先在原设备上为此用户名设置密码')
      if (response.status === 429) return setError('登录繁忙，请稍后再试')
      if (!response.ok) throw new Error()
      const { joker: saved, ...session } = SessionProfileSchema.parse(await response.json())
      cacheAvatar(session.name, saved ?? joker)
      localStorage.setItem(sessionKey, JSON.stringify(session))
      localStorage.removeItem(key)
      onLogin(session)
    } catch {
      setError('无法登录，请检查网络和服务器地址')
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="login">
      <nav className="tools">
        <Tool title="服务器设置" icon={Server} action={() => showSettings('server')} />
        <SettingsTools prefs={prefs} change={change} open={() => showSettings('game')} />
      </nav>
      <button className="login-joker" aria-label="选择小丑" disabled={busy} onClick={() => setPicking(true)}>
        <Avatar id={joker} />
      </button>
      {picking && (
        <Modal title="选择小丑" close={() => setPicking(false)}
          className={!prefs.motion ? 'still' : undefined}>
          <Picker value={joker} change={(id) => { select(id); setPicking(false) }} />
        </Modal>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <h1><img className="wordmark" src="/art/title.png" alt="Lulu Poker" draggable={false} /></h1>
        <label className="field-row">
          <span>用户名</span>
          <input
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={12}
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={busy}
          />
        </label>
        <div className="field-row">
          <label htmlFor="password">密码</label>
          <input
            id="password"
            name="password"
            type={visible ? 'text' : 'password'}
            autoComplete="current-password"
            maxLength={128}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={busy}
          />
          <button
            type="button"
            aria-label={visible ? '隐藏密码' : '显示密码'}
            onClick={() => reveal(!visible)}
          >
            {visible ? <EyeOff /> : <Eye />}
          </button>
        </div>
        {error ? (
          <p className="warning" role="alert">
            {error}
          </p>
        ) : (
          <p>
            {localStorage.getItem(account(name))
              ? '首次登录将为原账号设置密码'
              : '新用户名首次登录时自动注册'}
          </p>
        )}
        <button className="block red primary" disabled={busy}>
          <LogIn />
          {busy ? '登录中…' : '登录'}
        </button>
      </form>
      {settings === 'game' && (
        <Suspense fallback={null}>
          <LazySettings prefs={prefs} change={change} close={() => showSettings(undefined)} />
        </Suspense>
      )}
      {settings === 'server' && (
        <Modal title="服务器设置" close={() => showSettings(undefined)}>
          <Suspense fallback={null}>
            <LazyServerForm close={() => showSettings(undefined)} />
          </Suspense>
        </Modal>
      )}
    </main>
  )
}
