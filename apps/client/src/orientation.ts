import { useSyncExternalStore } from 'react'

export const landscape = window.matchMedia('(orientation: landscape)')

function subscribe(onChange: () => void) {
  landscape.addEventListener('change', onChange)
  return () => landscape.removeEventListener('change', onChange)
}

export const useLandscape = () => useSyncExternalStore(subscribe, () => landscape.matches)
