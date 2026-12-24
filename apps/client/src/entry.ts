import { Capacitor } from '@capacitor/core'
import './viewport.css'

// Keep one landscape viewport across rotations, including native dialogs and canvas coordinates.
if (window === window.top && !Capacitor.isNativePlatform() && matchMedia('(pointer: coarse)').matches) {
  const root = document.getElementById('root')!
  root.className = 'mobile-viewport'
  const frame = document.createElement('iframe')
  const url = new URL(location.href)
  url.searchParams.set('view', 'landscape')
  frame.title = document.title
  frame.src = url.href
  root.append(frame)
} else {
  void import('./main')
}
