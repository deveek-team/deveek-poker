import { useEffect, useState } from 'react'
import { version } from '../package.json'
import { native } from './network'

const build = document.documentElement.dataset.build!
export const versionLabel = `v${version} · ${build.slice(0, 7)}`

export function useWebUpdates(idle: boolean) {
  const [pending, setPending] = useState(false)

  useEffect(() => {
    if (!import.meta.env.PROD || native || !('serviceWorker' in navigator)) return
    const workers = navigator.serviceWorker
    // The controller may have changed while this document was loading.
    const identify = () => workers.controller?.postMessage('get-build')
    function onMessage(event: MessageEvent) {
      if (event.source === workers.controller && event.data?.type === 'build') {
        setPending(event.data.version !== build)
      }
    }
    workers.addEventListener('message', onMessage)
    workers.addEventListener('controllerchange', identify)
    identify()

    let checking = false
    async function check() {
      if (checking || document.hidden) return
      checking = true
      try {
        const registration = await workers.getRegistration()
        if (!registration) {
          await workers.register('/sw.js', { updateViaCache: 'none' })
          return
        }
        const response = await fetch('/version.json', { cache: 'no-store', signal: AbortSignal.timeout(6000) })
        if (!response.ok) return
        const { version } = await response.json()
        if (version !== build && !registration.installing) await registration.update()
      } catch {
        // Offline practice keeps the last complete build. Retry on the next check.
      } finally {
        checking = false
      }
    }
    void check()
    const timer = window.setInterval(check, 60_000)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('online', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('online', check)
      workers.removeEventListener('message', onMessage)
      workers.removeEventListener('controllerchange', identify)
    }
  }, [])

  useEffect(() => {
    if (!pending || !idle) return
    try {
      ;(window.top ?? window).location.reload()
    } catch {
      location.reload()
    }
  }, [pending, idle])
}
