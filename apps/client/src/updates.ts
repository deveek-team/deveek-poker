import { useEffect, useRef, useState } from 'react'
import { version } from '../package.json'
import { fadeOutMusic } from './music'
import { native } from './network'

const build = document.documentElement.dataset.build!
export const versionLabel = `v${version} · ${build.slice(0, 7)}`
const TRANSITION_KEY = 'poker-update-transition'
const TRANSITION_TTL = 15000

type Status =
  | 'idle'
  | 'checking'
  | 'current'
  | 'downloading'
  | 'ready'
  | 'failed'
  | 'repairing'
  | 'repaired'
  | 'repairFailed'
  | 'applying'

type PreviewStatus = Extract<Status, 'ready' | 'repaired' | 'failed' | 'applying'>

const previewStatuses = new Set<PreviewStatus>(['ready', 'repaired', 'failed', 'applying'])
const devPreview: PreviewStatus | undefined = (() => {
  if (!import.meta.env.DEV) return undefined
  const value = new URLSearchParams(location.search).get('updatePreview') as PreviewStatus | null
  return value && previewStatuses.has(value) ? value : undefined
})()

const enabled = (import.meta.env.PROD && !native) || Boolean(devPreview)

export type WebUpdates = {
  status: Status
  canRepair: boolean
  applyingKind: 'update' | 'repair'
  check: (repair?: boolean) => void
  apply: () => void
}

export function consumeUpdateTransition(): boolean {
  try {
    const raw = sessionStorage.getItem(TRANSITION_KEY)
    if (!raw) return false
    sessionStorage.removeItem(TRANSITION_KEY)
    const parsed = JSON.parse(raw) as { ts?: number }
    return typeof parsed?.ts === 'number' && Date.now() - parsed.ts < TRANSITION_TTL
  } catch {
    return false
  }
}

function markUpdateTransition() {
  try {
    sessionStorage.setItem(TRANSITION_KEY, JSON.stringify({ ts: Date.now() }))
  } catch {
    // Restricted storage still reloads normally.
  }
}

function pageLocation() {
  try {
    if (window.top?.location.origin === location.origin) return window.top.location
  } catch {
    // Embedded by another origin.
  }
  return location
}

function repairCache(controller: ServiceWorker) {
  return new Promise<void>((resolve, reject) => {
    const { port1, port2 } = new MessageChannel()
    const finish = (ok: boolean) => {
      clearTimeout(timer)
      port1.close()
      if (ok) resolve()
      else reject()
    }
    const timer = window.setTimeout(() => finish(false), 90000)
    port1.onmessage = event => finish(event.data === true)
    controller.postMessage({ type: 'repair', version: build }, [port2])
  })
}

export function useWebUpdates(idle: boolean, motion = true): WebUpdates | undefined {
  const [status, setStatus] = useState<Status>(() => devPreview ?? 'idle')
  const [canRepair, setCanRepair] = useState(false)
  const [applyingKind, setApplyingKind] = useState<'update' | 'repair'>('update')
  const checkNow = useRef<(repair?: boolean) => void>(() => {})
  const destination = useRef<string | undefined>(undefined)
  const applying = useRef(devPreview === 'applying')
  const motionRef = useRef(motion)
  motionRef.current = motion
  const statusRef = useRef(status)
  statusRef.current = status

  useEffect(() => {
    if (!enabled || devPreview) return
    let workers: ServiceWorkerContainer | undefined
    try {
      workers = navigator.serviceWorker
    } catch {
      // Storage restrictions can block even reading navigator.serviceWorker.
    }
    let stopped = false
    let checking = false
    let queued: 'check' | 'repair' | undefined
    let failures = 0
    let timer: number
    let installed = ''
    let ready = false
    let retryRepair = false
    let controllerChanged = false
    const identify = () => {
      const controller = workers?.controller
      if (!controller) return
      if (controller.state === 'activated') {
        controller.postMessage('get-build')
        return
      }
      const onState = () => {
        if (controller.state === 'activated' || controller.state === 'redundant') {
          controller.removeEventListener('statechange', onState)
          if (!stopped && controller.state === 'activated' && workers?.controller === controller) {
            controller.postMessage('get-build')
          }
        }
      }
      controller.addEventListener('statechange', onState)
    }
    const onControllerChange = () => {
      controllerChanged = true
      identify()
    }
    function onMessage(event: MessageEvent) {
      if (event.source !== workers?.controller || event.data?.type !== 'build') return
      installed = event.data.version
      setCanRepair(installed === build)
      if (controllerChanged && installed !== build) {
        // A different tab completed an update while this one stays on the previous build.
        ready = true
        destination.current = undefined
        setStatus('ready')
      }
    }
    workers?.addEventListener('message', onMessage)
    workers?.addEventListener('controllerchange', onControllerChange)
    identify()

    async function syncWorker(registration: ServiceWorkerRegistration | undefined, target: string) {
      if (!registration || !workers) throw new Error('Missing registration')
      if (!registration.installing) await registration.update()
      const worker = registration.installing ?? registration.waiting
      if (worker) await activation(worker)
      await confirmBuild(workers, target)
      installed = target
      setCanRepair(installed === build)
    }

    async function check(manual = false, repair = false) {
      if (stopped || ready || applying.current || document.hidden) return
      if (checking) {
        if (manual) {
          queued = repair ? 'repair' : 'check'
          setStatus(repair ? 'repairing' : 'checking')
        }
        return
      }
      checking = true
      clearTimeout(timer)
      if (manual || repair) setStatus(repair ? 'repairing' : 'checking')
      try {
        const url = manual ? '/version.json?t=' + Date.now() : '/version.json'
        const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(6000) })
        if (!response.ok) throw new Error('Version unavailable')
        const { version: target } = await response.json()
        if (typeof target !== 'string' || !/^[0-9a-f]{16}$/.test(target)) throw new Error('Invalid version')
        let registration: ServiceWorkerRegistration | undefined
        if (workers) {
          try {
            registration = await workers.getRegistration() ?? await workers.register('/sw.js', { updateViaCache: 'none' })
          } catch (error) {
            if (workers.controller) throw error
          }
        }
        if (stopped || ready || applying.current) return
        if (workers?.controller && !installed) {
          installed = await readBuild(workers)
          if (installed) setCanRepair(installed === build)
        }
        if (stopped || ready || applying.current) return
        if (target === build) {
          // Network-first navigation can load the latest HTML before the previous SW upgrades.
          if (workers?.controller && installed && installed !== build) {
            await syncWorker(registration, target)
          }
          if (stopped || ready || applying.current) return
          if (repair && workers?.controller) {
            await repairCache(workers.controller)
            ready = true
            setStatus('repaired')
          } else {
            setStatus(manual ? 'current' : 'idle')
          }
        } else if (!workers?.controller) {
          // Validate the same cache-busted URL we'll navigate to, including room and view parameters.
          const next = new URL(pageLocation().href)
          if (!manual && next.searchParams.get('_build') === target) throw new Error('Stale entry')
          next.searchParams.set('_build', target)
          const html = await fetch(next, { cache: 'no-store', signal: AbortSignal.timeout(6000) })
          if (!html.ok || !(await html.text()).includes('data-build="' + target + '"')) throw new Error('Stale entry')
          if (ready || applying.current) return
          ready = true
          destination.current = next.href
          setStatus('ready')
        } else {
          if (installed !== target) {
            setStatus('downloading')
            await syncWorker(registration, target)
          }
          if (stopped || applying.current) return
          ready = true
          destination.current = undefined
          setStatus('ready')
        }
        failures = 0
        retryRepair = false
      } catch {
        if (ready || stopped || applying.current) return
        failures++
        retryRepair = repair
        setStatus(repair ? 'repairFailed' : 'failed')
      } finally {
        checking = false
        const delay = failures === 1 ? 10000 : failures === 2 ? 30000 : 60000
        if (queued && !document.hidden && !applying.current) {
          const action = queued
          queued = undefined
          void check(true, action === 'repair')
        } else if (!stopped && !ready && !applying.current) timer = window.setTimeout(automatic, delay)
      }
    }
    const automatic = () => void check(false, retryRepair)
    checkNow.current = repair => void check(true, repair)
    // On a cold visit without an active Service Worker yet, wait until first paint & core
    // fonts settle before starting the background precache so SW never competes with initial load.
    let cancelColdStart: (() => void) | undefined
    if (workers && !workers.controller) {
      let launched = false
      let fallbackTimer: number | undefined
      let idleId: number | undefined
      const launch = () => {
        if (launched || stopped) return
        launched = true
        clearTimeout(fallbackTimer)
        if (idleId !== undefined && typeof window.cancelIdleCallback === 'function') {
          window.cancelIdleCallback(idleId)
        }
        window.removeEventListener('load', scheduleLaunch)
        automatic()
      }
      const scheduleLaunch = () => {
        if (launched || stopped) return
        const settle = () => {
          if (launched || stopped) return
          if (typeof window.requestIdleCallback === 'function') {
            idleId = window.requestIdleCallback(launch, { timeout: 400 })
          } else {
            fallbackTimer = window.setTimeout(launch, 120)
          }
        }
        void Promise.race([
          document.fonts?.ready ?? Promise.resolve(),
          new Promise<void>((resolve) => window.setTimeout(resolve, 1500)),
        ]).then(settle)
      }
      fallbackTimer = window.setTimeout(launch, 2000)
      if (document.readyState === 'complete') scheduleLaunch()
      else window.addEventListener('load', scheduleLaunch, { once: true })
      cancelColdStart = () => {
        launched = true
        clearTimeout(fallbackTimer)
        if (idleId !== undefined && typeof window.cancelIdleCallback === 'function') {
          window.cancelIdleCallback(idleId)
        }
        window.removeEventListener('load', scheduleLaunch)
      }
    } else {
      automatic()
    }
    document.addEventListener('visibilitychange', automatic)
    window.addEventListener('online', automatic)
    return () => {
      stopped = true
      cancelColdStart?.()
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', automatic)
      window.removeEventListener('online', automatic)
      workers?.removeEventListener('message', onMessage)
      workers?.removeEventListener('controllerchange', onControllerChange)
    }
  }, [])

  const apply = () => {
    if (applying.current) return
    applying.current = true
    const smooth = motionRef.current
    setApplyingKind(statusRef.current === 'repaired' ? 'repair' : 'update')
    setStatus('applying')
    fadeOutMusic(smooth ? 240 : 0)
    markUpdateTransition()
    const navigate = () => {
      const page = pageLocation()
      if (import.meta.env.DEV && devPreview) {
        const next = new URL(page.href)
        next.searchParams.delete('updatePreview')
        page.replace(next.href)
        return
      }
      if (destination.current) page.replace(destination.current)
      else page.reload()
    }
    window.setTimeout(navigate, smooth ? 350 : 30)
  }

  useEffect(() => {
    if (devPreview || !idle || (status !== 'ready' && status !== 'repaired')) return
    apply()
  }, [status, idle])

  return enabled
    ? {
        status,
        canRepair,
        applyingKind,
        check: repair => {
          if (import.meta.env.DEV && devPreview) {
            setStatus(repair ? 'repaired' : 'ready')
            return
          }
          checkNow.current(repair)
        },
        apply,
      }
    : undefined
}

function readBuild(workers: ServiceWorkerContainer) {
  return new Promise<string>((resolve) => {
    const finish = (version: string) => {
      clearTimeout(timer)
      workers.removeEventListener('message', received)
      resolve(version)
    }
    const received = (event: MessageEvent) => {
      if (event.source === workers.controller && event.data?.type === 'build') {
        finish(event.data.version)
      }
    }
    const timer = window.setTimeout(() => finish(''), 2000)
    workers.addEventListener('message', received)
    workers.controller?.postMessage('get-build')
  })
}

function confirmBuild(workers: ServiceWorkerContainer, target: string) {
  return new Promise<void>((resolve, reject) => {
    const finish = (ok: boolean) => {
      clearTimeout(timer)
      workers.removeEventListener('message', received)
      if (ok) resolve()
      else reject()
    }
    const received = (event: MessageEvent) => {
      if (event.source === workers.controller && event.data?.type === 'build') {
        finish(event.data.version === target)
      }
    }
    const timer = window.setTimeout(() => finish(false), 6000)
    workers.addEventListener('message', received)
    workers.controller?.postMessage('get-build')
  })
}

function activation(worker: ServiceWorker) {
  return new Promise<void>((resolve, reject) => {
    const finish = () => {
      clearTimeout(timer)
      worker.removeEventListener('statechange', changed)
      if (worker.state === 'activated') resolve()
      else reject()
    }
    const changed = () => {
      if (worker.state === 'activated' || worker.state === 'redundant') finish()
    }
    const timer = window.setTimeout(finish, 90000)
    worker.addEventListener('statechange', changed)
    changed()
  })
}
