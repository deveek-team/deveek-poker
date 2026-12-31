import './fonts.css'
import './window-frame.css'
import './viewport.css'

const win = window as typeof window & {
  Capacitor?: { isNativePlatform?: () => boolean }
  CapacitorCustomPlatform?: { name?: string }
  androidBridge?: unknown
  webkit?: { messageHandlers?: { bridge?: unknown } }
}

const isNative = Boolean(
  win.Capacitor?.isNativePlatform?.() ||
    (win.CapacitorCustomPlatform?.name && win.CapacitorCustomPlatform.name !== 'web') ||
    win.androidBridge ||
    win.webkit?.messageHandlers?.bridge,
)

const shouldWrap =
  window === window.top &&
  !isNative &&
  (matchMedia('(pointer: coarse)').matches || innerWidth < innerHeight)

if (shouldWrap) {
  const root = document.getElementById('root')!
  root.className = 'landscape-viewport'
  let rotated = innerWidth < innerHeight
  let imeOpen = false
  let imeOpenedWidth = 0
  let closeHost: ((commit: boolean) => void) | undefined

  const applyRotation = (next: boolean) => {
    rotated = next
    root.classList.toggle('is-rotated', rotated)
  }

  const syncRotation = () => {
    if (imeOpen) {
      // Ignore keyboard height shrink in portrait; only un-rotate on real physical rotation to landscape.
      if (innerWidth > imeOpenedWidth + 80 && innerWidth >= innerHeight) {
        closeHost?.(true)
        applyRotation(false)
      }
      return
    }
    applyRotation(innerWidth < innerHeight)
  }

  applyRotation(rotated)
  const frame = document.createElement('iframe')
  const url = new URL(location.href)
  url.searchParams.set('view', 'landscape')
  frame.title = document.title
  frame.allow = 'autoplay; clipboard-write'
  frame.src = url.href
  root.append(frame)

  void import('./mobile-input').then(({ attachMobileInputHost }) => {
    const host = attachMobileInputHost(
      () => rotated,
      (open) => {
        imeOpen = open
        if (open) imeOpenedWidth = innerWidth
        else syncRotation()
      },
    )
    closeHost = host.close
  })

  window.addEventListener('resize', syncRotation)
  window.addEventListener('orientationchange', syncRotation)
  screen.orientation?.addEventListener?.('change', syncRotation)
} else {
  void import('./main')
}
