import type { GtoAdvice, GtoPosition } from '@deveek/poker-engine/gto'
import type { GtoWorkerRequest, GtoWorkerResponse } from './gto-worker'

let worker: Worker | undefined
let workerDisabled = false
let seq = 0
const pending = new Map<number, { resolve: (advice: GtoAdvice) => void; reject: (err: Error) => void }>()
const cache = new Map<string, GtoAdvice>()

function getWorker(): Worker | undefined {
  if (workerDisabled || typeof Worker === 'undefined') return undefined
  if (!worker) {
    try {
      worker = new Worker(new URL('./gto-worker.ts', import.meta.url), { type: 'module' })
      worker.addEventListener('message', (event: MessageEvent<GtoWorkerResponse>) => {
        const { id, advice, error } = event.data
        const job = pending.get(id)
        if (!job) return
        pending.delete(id)
        if (advice) job.resolve(advice)
        else job.reject(new Error(error || 'GTO 计算失败'))
      })
      worker.addEventListener('error', () => {
        workerDisabled = true
        worker?.terminate()
        worker = undefined
        for (const [id, job] of pending) {
          pending.delete(id)
          job.reject(new Error('worker-failed'))
        }
      })
    } catch {
      workerDisabled = true
      return undefined
    }
  }
  return worker
}

export function cachedGtoAdvice(key: string): GtoAdvice | undefined {
  return cache.get(key)
}

export async function requestGtoAdvice(key: string, position: GtoPosition): Promise<GtoAdvice> {
  const hit = cache.get(key)
  if (hit) return hit

  const remember = (advice: GtoAdvice) => {
    if (cache.size >= 16) cache.delete(cache.keys().next().value!)
    cache.set(key, advice)
    return advice
  }

  const w = getWorker()
  if (w) {
    try {
      const advice = await new Promise<GtoAdvice>((resolve, reject) => {
        const id = ++seq
        pending.set(id, { resolve, reject })
        w.postMessage({ id, position } satisfies GtoWorkerRequest)
      })
      return remember(advice)
    } catch (e) {
      if (!(e instanceof Error) || e.message !== 'worker-failed') throw e
    }
  }

  const { analyzeGto } = await import('@deveek/poker-engine/gto')
  return remember(analyzeGto(position))
}
