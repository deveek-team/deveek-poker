import { Capacitor } from '@capacitor/core'
import './fonts.css'
import './window-frame.css'
import './viewport.css'
import { attachMobileInputHost } from './mobile-input'

const shouldWrap =
  window === window.top &&
  !Capacitor.isNativePlatform() &&
  (matchMedia('(pointer: coarse)').matches || innerWidth < innerHeight)

if (shouldWrap) {
  const root = document.getElementById('root')!
  root.className = 'landscape-viewport'
  let rotated = innerWidth < innerHeight
  let imeOpen = false
  let imeOpenedWidth = 0

  const applyRotation = (next: boolean) => {
    rotated = next
    root.classList.toggle('is-rotated', rotated)
  }

  const syncRotation = () => {
    if (imeOpen) {
      // Ignore keyboard height shrink in portrait; only un-rotate on real physical rotation to landscape.
      if (innerWidth > imeOpenedWidth + 80 && innerWidth >= innerHeight) {
        host.close(true)
        applyRotation(false)
      }
      return
    }
    applyRotation(innerWidth < innerHeight)
  }

  const host = attachMobileInputHost(
    () => rotated,
    (open) => {
      imeOpen = open
      if (open) imeOpenedWidth = innerWidth
      else syncRotation()
    },
  )

  applyRotation(rotated)
  const frame = document.createElement('iframe')
  const url = new URL(location.href)
  url.searchParams.set('view', 'landscape')
  frame.title = document.title
  frame.allow = 'autoplay; clipboard-write'
  frame.src = url.href
  root.append(frame)

  window.addEventListener('resize', syncRotation)
  window.addEventListener('orientationchange', syncRotation)
  screen.orientation?.addEventListener?.('change', syncRotation)
} else {
  void import('./main')
}
