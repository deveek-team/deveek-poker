import { useEffect, useRef, useState } from 'react'
import { version } from '../package.json'
import { native } from './network'

const build = document.documentElement.dataset.build!
export const versionLabel = `v${version} · ${build.slice(0, 7)}`
const enabled = import.meta.env.PROD && !native
type Status = 'idle' | 'checking' | 'current' | 'downloading' | 'ready' | 'failed' | 'repairing' | 'repaired' | 'repairFailed'
export type WebUpdates = {
  status: Status
  canRepair: boolean
  check: (repair?: boolean) => void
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

export function useWebUpdates(idle: boolean): WebUpdates | undefined {
  const [status, setStatus] = useState<Status>('idle')
  const [canRepair, setCanRepair] = useState(false)
  const checkNow = useRef<(repair?: boolean) => void>(() => {})
  const destination = useRef<string | undefined>(undefined)

  useEffect(() => {
    if (!enabled) return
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
    const identify = () => workers?.controller?.postMessage('get-build')
    function onMessage(event: MessageEvent) {
      if (event.source !== workers?.controller || event.data?.type !== 'build') return
      installed = event.data.version
      setCanRepair(installed === build)
      if (installed !== build) {
        // A different tab can complete the update while this one is playing.
        ready = true
        destination.current = undefined
        setStatus('ready')
      }
    }
    workers?.addEventListener('message', onMessage)
    workers?.addEventListener('controllerchange', identify)
    identify()

    async function check(manual = false, repair = false) {
      if (stopped || ready || document.hidden) return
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
        if (stopped || ready) return
        if (target === build) {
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
          if (ready) return
          destination.current = next.href
          setStatus('ready')
        } else {
          if (installed !== target) {
            setStatus('downloading')
            if (!registration) throw new Error('Missing registration')
            if (!registration.installing) await registration.update()
            const worker = registration.installing ?? registration.waiting
            if (worker) await activation(worker)
            if (!ready) await confirmBuild(workers, target)
          }
          destination.current = undefined
          setStatus('ready')
        }
        failures = 0
        retryRepair = false
      } catch {
        if (ready || stopped) return
        failures++
        retryRepair = repair
        setStatus(repair ? 'repairFailed' : 'failed')
      } finally {
        checking = false
        const delay = failures === 1 ? 10000 : failures === 2 ? 30000 : 60000
        if (queued && !document.hidden) {
          const action = queued
          queued = undefined
          void check(true, action === 'repair')
        } else if (!stopped && !ready) timer = window.setTimeout(automatic, delay)
      }
    }
    const automatic = () => void check(false, retryRepair)
    checkNow.current = repair => void check(true, repair)
    automatic()
    document.addEventListener('visibilitychange', automatic)
    window.addEventListener('online', automatic)
    return () => {
      stopped = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', automatic)
      window.removeEventListener('online', automatic)
      workers?.removeEventListener('message', onMessage)
      workers?.removeEventListener('controllerchange', identify)
    }
  }, [])

  useEffect(() => {
    if (!idle || (status !== 'ready' && status !== 'repaired')) return
    const page = pageLocation()
    if (destination.current) page.replace(destination.current)
    else page.reload()
  }, [status, idle])

  return enabled ? { status, canRepair, check: repair => checkNow.current(repair) } : undefined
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
