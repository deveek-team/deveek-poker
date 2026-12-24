import { analyzeGto, type GtoAdvice, type GtoPosition } from '@deveek/poker-engine/gto'

export interface GtoWorkerRequest {
  id: number
  position: GtoPosition
}

export interface GtoWorkerResponse {
  id: number
  advice?: GtoAdvice
  error?: string
}

self.addEventListener('message', (event: MessageEvent<GtoWorkerRequest>) => {
  const { id, position } = event.data
  try {
    const advice = analyzeGto(position)
    self.postMessage({ id, advice } satisfies GtoWorkerResponse)
  } catch (err) {
    self.postMessage({
      id,
      error: err instanceof Error ? err.message : 'GTO 计算失败',
    } satisfies GtoWorkerResponse)
  }
})
